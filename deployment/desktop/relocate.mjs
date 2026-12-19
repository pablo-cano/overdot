import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const manifest = join(process.argv[2], 'web/apps/web/.next/required-server-files.json');
const settings = JSON.parse(await readFile(manifest, 'utf8'));
const { config } = settings;
const original = config.repoRoot;
config.outputFileTracingRoot = '../..';
config.repoRoot = '../..';
if (config.turbopack) config.turbopack.root = '../..';
settings.appDir = '.';
const payload = JSON.stringify(settings);
if (original && original !== '../..' && payload.includes(JSON.stringify(original).slice(1,-1)))
  throw Error('A build path remains in the desktop manifest.');
await writeFile(manifest + '.new', payload, { flag:'wx' });
await rename(manifest + '.new', manifest);
