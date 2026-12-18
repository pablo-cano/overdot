import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = file => readFileSync(resolve(root, file), 'utf8');
const name = JSON.parse(read('package.json')).name;
assert.ok(['overdot-community', 'overdot-website'].includes(name));
const website = name === 'overdot-website';
const shared = ['AGENTS.md', 'README.md', 'CONTRIBUTING.md', 'SECURITY.md', 'NOTICE.md', 'THIRD_PARTY_NOTICES.md', 'docs/README.md'];
const app = ['LICENSE', 'apps/worker', 'packages/db', 'apps/web/src/app/api', 'apps/web/src/app/workspace', 'deployment/community'];
const site = ['COMMUNITY-LICENSE', 'apps/web/src/website', 'apps/web/src/app/news', 'apps/web/src/app/store', 'apps/web/src/server/official-store.ts', 'compose.website.yaml'];
for (const path of [...shared, ...(website ? site : app)]) assert.ok(existsSync(resolve(root, path)), 'Missing ' + path);
for (const path of ['deployment/cloud', '.pi', ...(website ? app : site)]) assert.ok(!existsSync(resolve(root, path)), 'Unexpected ' + path);
const docs = readdirSync(resolve(root, 'docs'), { recursive: true }).filter(x => x.endsWith('.md')).map(x => 'docs/' + x);
for (const file of new Set([...shared, ...docs])) {
  for (const [, href] of read(file).matchAll(/\]\(([^)\s]+)\)/gu)) {
    if (/^https?:\/\//u.test(href)) continue;
    const [path, anchor] = href.split('#');
    const target = path ? resolve(root, dirname(file), path) : resolve(root, file);
    assert.ok(!relative(root, target).startsWith('..') && existsSync(target), file + ' → ' + href);
    if (anchor && target.endsWith('.md')) {
      const headings = [...readFileSync(target, 'utf8').matchAll(/^#+ (.+)$/gmu)].map(([, title]) =>
        title.toLowerCase().replace(/[^\w -]/gu, '').replaceAll(' ', '-'));
      assert.ok(headings.includes(anchor), file + ' → ' + href);
    }
  }
}

function keys(value, path = '') {
  if (typeof value === 'string') return [path];
  assert.ok(value && typeof value === 'object', path);
  return Object.keys(value).sort().flatMap(key => keys(value[key], path + '.' + key));
}
for (const group of website ? ['messages', 'website'] : ['messages']) {
  const shape = locale => keys(JSON.parse(read('apps/web/src/' + group + '/' + locale + '.json')));
  const reference = shape('en');
  for (const locale of ['de', 'es', 'fr', 'it', 'ko']) assert.deepEqual(shape(locale), reference, group + '/' + locale);
}
console.log(name + ' documentation, boundaries and translation keys passed.');
