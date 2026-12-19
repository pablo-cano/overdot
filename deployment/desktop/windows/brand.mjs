import assert from 'node:assert/strict';
import { readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Data, NtExecutable, NtExecutableResource, Resource } from 'resedit';
import sharp from 'sharp';

const [, , directory, version] = process.argv;
const original = join(directory, 'electron.exe');
const target = join(directory, 'Overdot.exe');
const source = await readFile(new URL('../../../apps/web/public/overdot-512.png', import.meta.url));
const sizes = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256];
const file = new Data.IconFile();
for (const size of sizes) {
  const logo = sharp(source).resize(size, size).ensureAlpha();
  if (size === 256) {
    file.icons.push({ data: Data.RawIconItem.from(await logo.png().toBuffer(), size, size, 32) });
    continue;
  }
  const pixels = await logo.flip().raw().toBuffer();
  const stride = 4 * Math.ceil(size / 32);
  const dib = Buffer.alloc(40 + pixels.length + stride * size);
  dib.writeUInt32LE(40);
  dib.writeUInt32LE(size, 4);
  dib.writeUInt32LE(size * 2, 8);
  dib.writeUInt16LE(1, 12);
  dib.writeUInt16LE(32, 14);
  dib.writeUInt32LE(pixels.length, 20);
  for (let i = 0; i < pixels.length; i += 4) {
    const [red, green, blue, alpha] = pixels.subarray(i, i + 4);
    dib.set([blue, green, red, alpha], 40 + i);
    if (!alpha) {
      const x = i / 4 % size;
      const y = Math.floor(i / 4 / size);
      dib[40 + pixels.length + y * stride + (x >> 3)] |= 128 >> (x % 8);
    }
  }
  file.icons.push({ data: Data.IconItem.from(size, size, dib) });
}
const icons = file.icons.map(icon => icon.data);
const exe = NtExecutable.from(await readFile(original), { ignoreCert: true });
const resources = NtExecutableResource.from(exe);
const groups = Resource.IconGroupEntry.fromEntries(resources.entries);
assert.ok(groups.length);
for (const group of groups) {
  Resource.IconGroupEntry.replaceIconsForResource(resources.entries, group.id, group.lang, icons);
}
const versions = Resource.VersionInfo.fromEntries(resources.entries);
assert.ok(versions.length);
for (const info of versions) {
  for (const language of info.getAllLanguagesForStringValues()) {
    info.setFileVersion(version, language.lang);
    info.setProductVersion(version, language.lang);
    info.setStringValues(language, {
      ProductName: 'Overdot Community', FileDescription: 'Overdot Community',
      CompanyName: 'Overdot Community contributors', InternalName: 'Overdot', OriginalFilename: 'Overdot.exe',
    });
  }
  info.outputToResourceEntries(resources.entries);
}
resources.outputResource(exe);
await writeFile(join(directory, 'overdot.ico'), Buffer.from(file.generate()));
await writeFile(target, Buffer.from(exe.generate()), { flag: 'wx' });
const built = NtExecutableResource.from(NtExecutable.from(await readFile(target)));
const embedded = Resource.IconGroupEntry.fromEntries(built.entries);
assert.equal(embedded.length, groups.length);
const bytes = icon => Buffer.from(icon.isRaw() ? icon.bin : icon.generate());
for (const group of embedded) {
  assert.deepEqual(group.getIconItemsFromEntries(built.entries).map(bytes), icons.map(bytes));
}
await unlink(original);
