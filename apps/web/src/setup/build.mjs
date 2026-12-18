import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const here = import.meta.dirname;
const locales = ['en','es','de','fr','it','ko'];
const resources = Object.fromEntries(locales.map(lang => {
  const { InstallationAssistant: Setup, Desktop } = JSON.parse(readFileSync(join(here, '../messages/' + lang + '.json'), 'utf8'));
  return [lang, { ...Setup, tools: Desktop.tools, backup: Desktop.backup }];
}));
const target = process.argv.includes('--docker') ? 'docker' : process.argv.includes('--hosting') ? 'render' : 'desktop';
const page = readFileSync(join(here,'index.html'),'utf8')
  .replace('__RESOURCES__', () => JSON.stringify(resources).replaceAll('<', '\\u003c'))
  .replace('__PROGRAM__', () => readFileSync(join(here,'wizard.js'),'utf8')
    .replace('__DEFAULT_HOST__',target)
    .replace('__KIT__', String(process.argv.includes('--kit'))));
writeFileSync(process.argv[2] || join(here, '../../public/setup.html'),page);
