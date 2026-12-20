import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';
import postcss from 'postcss';
import tailwind from '@tailwindcss/postcss';

const here = import.meta.dirname;
const read = file => readFileSync(join(here, file), 'utf8');
const locales = ['en','es','de','fr','it','ko'];
const resources = Object.fromEntries(locales.map(lang => {
  const { InstallationAssistant, SetupGuide, Desktop, Common, Updates } = JSON.parse(read('../messages/' + lang + '.json'));
  return [lang, { ...InstallationAssistant, ...SetupGuide, about: Updates.about, updateGuide: Updates.guide, tools: Desktop.tools, backup: Desktop.backup,
    credentials: Desktop.credentials, noVault: Desktop.noVault, useDark: Common.useDark, useLight: Common.useLight }];
}));
const target = process.argv.includes('--docker') ? 'docker' : process.argv.includes('--hosting') ? 'render' : 'home';
const remote = process.argv.includes('--github');
const kit = remote || process.argv.includes('--kit');
const { version } = JSON.parse(read('../../../../package.json'));
const script = await build({
  absWorkingDir: here, entryPoints: ['wizard.tsx'], bundle: true, minify: true, write: false,
  platform: 'browser', target: 'es2022', jsx: 'automatic', legalComments: 'inline',
  define: { __VERSION__: JSON.stringify(version), 'process.env.NODE_ENV': '"production"', __KIT__: String(kit), __GITHUB__: String(remote), __TARGET__: JSON.stringify(target) },
});
const css = await postcss([tailwind({ base:here, optimize:true })]).process(read('setup.css'),{ from:join(here,'setup.css') });
const font = readFileSync(join(here,'../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2')).toString('base64');
const page = read('index.html')
  .replace('__CSS__', () => css.css.replace('__INTER__',font))
  .replace('__RESOURCES__', () => JSON.stringify(resources).replaceAll('<', '\\u003c'))
  .replace('__PROGRAM__', () => script.outputFiles[0].text.replaceAll(/<\/script/giu, '<\\/script'));
writeFileSync(process.argv[2] || join(here, '../../public/setup.html'),page);
