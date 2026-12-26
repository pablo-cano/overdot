import { mkdir, readFile, writeFile, stat } from 'node:fs/promises';
import { join, basename } from 'node:path';
import { manifest, packageFiles, scaffold, simulate, serve } from './index';
const [command, dir, value] = process.argv.slice(2);
try {
  if (!dir) throw Error();
  const file = join(dir, 'extension.json');
  if (command === 'init') {
    const spec = scaffold(basename(dir));
    await mkdir(dir);
    await writeFile(file, JSON.stringify(spec, null, 2) + '\n', { flag: 'wx' });
  } else {
    if ((await stat(file)).size > 128000) throw Error();
    const data = manifest.parse(JSON.parse(await readFile(file, 'utf8')));
    if (command === 'pack') {
      await mkdir(join(dir, 'dist'));
      for (const [name, content] of Object.entries(packageFiles(data)))
        await writeFile(join(dir, 'dist', name), JSON.stringify(content, null, 2) + '\n', { flag: 'wx' });
    } else if (command === 'serve') await serve(data);
    else if (command === 'test') console.log(simulate(data, value ?? 'example'));
    else if (command === 'check') console.log(data.name, data.version, data.permissions);
    else throw Error();
  }
} catch {
  console.error(
    'Expected init, check, test, serve or pack and a valid extension directory. Use a new output directory.',
  );
  process.exitCode = 1;
}
