const { createCipheriv, createDecipheriv, randomBytes, scrypt } = require('node:crypto');
const { existsSync, createReadStream, createWriteStream } = require('node:fs');
const { copyFile, link, lstat, mkdir, mkdtemp, open, readFile, readdir, realpath, rename, rm, unlink, writeFile } = require('node:fs/promises');
const { dirname, join, relative, resolve, sep } = require('node:path');
const { pipeline } = require('node:stream/promises');
const { promisify } = require('node:util');
const { createGzip, createGunzip } = require('node:zlib');

function signature(version) {
  if (!/^\d{1,8}\.\d{1,8}\.\d{1,8}$/u.test(version)) throw Error('Invalid desktop version');
  return Buffer.from('OverdotPG18v2:' + version.padEnd(26));
}
const maximum = 16 * 1024 ** 3;
const invalid = () => { throw Error('Invalid desktop backup'); };

function key(pass, salt) {
  if (typeof pass !== 'string' || pass.length < 12 || pass.length > 256) invalid();
  return promisify(scrypt)(pass, salt, 32, { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 ** 2 });
}

function pathFor(root, path) {
  const segments = path.split('/');
  if (!['postgres', 'objects', 'profile.json'].includes(segments[0]) || path.length > 1024 ||
    segments.some(part => !/^[a-zA-Z0-9._-]+$/u.test(part) || part === '..' || part === '.' || part === 'postmaster.pid')) invalid();
  return join(root, path);
}

async function validate(root) {
  for (const dir of [root, join(root, 'postgres'), join(root, 'postgres/global'), join(root, 'objects')]) {
    if (!(await lstat(dir)).isDirectory()) invalid();
  }
  const get = async path => {
    const file = join(root, path);
    if (!(await lstat(file)).isFile()) invalid();
    return readFile(file, 'utf8');
  };
  const profile = JSON.parse(await get('profile.json'));
  const validToken = value => typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value);
  if (process.platform !== 'linux' && ![profile.secret, profile.password].every(validToken)) invalid();
  if ((profile.platform ?? 'linux') !== process.platform || existsSync(join(root, 'postgres/postmaster.pid')) || profile.version !== 1 || !/^[0-9]+$/u.test(profile.system) ||
      !validToken(profile.id) || await get('objects/.desktop-profile') !== profile.id ||
      (await get('postgres/PG_VERSION')).trim() !== '18' || !(await lstat(join(root, 'postgres/global/pg_control'))).isFile()) invalid();
}

async function* records(root, directory = root, limit = { bytes: 0, entries: 0 }) {
  for (const name of await readdir(directory)) {
    const path = relative(root, join(directory, name)).split(sep).join('/');
    const file = pathFor(root, path);
    const stat = await lstat(file);
    if (!stat.isFile() && !stat.isDirectory()) invalid();
    const size = stat.isDirectory() ? -1 : stat.size;
    if (++limit.entries > 150000 || (limit.bytes += Math.max(size, 0)) > maximum) invalid();
    const header = Buffer.from(JSON.stringify([path, size]));
    const length = Buffer.alloc(4);
    length.writeUInt32BE(header.length);
    yield length;
    yield header;
    if (size === -1) yield* records(root, file, limit);
    else yield* createReadStream(file);
  }
  if (directory === root) yield Buffer.alloc(4);
}

async function backup(profile, target, pass, version) {
  const magic = signature(version);
  const root = join(profile, 'store');
  await validate(root);
  if (existsSync(target) || (await realpath(dirname(target)) + sep).startsWith(resolve(profile) + sep)) invalid();
  const salt = randomBytes(16), iv = randomBytes(12);
  const header = Buffer.concat([magic, salt, iv]);
  const cipher = createCipheriv('aes-256-gcm', await key(pass, salt), iv);
  cipher.setAAD(header);
  const temp = target + '.' + randomBytes(16).toString('hex');
  try {
    await writeFile(temp, header, { mode: 0o600, flag: 'wx' });
    await pipeline(records(root), createGzip({ level: 1 }), cipher, createWriteStream(temp, { flags: 'a' }));
    await writeFile(temp, cipher.getAuthTag(), { flag: 'a', flush: true });
    await link(temp, target);
  } finally { await unlink(temp).catch(() => {}); }
}

async function unpack(input, root) {
  const iterator = input[Symbol.asyncIterator]();
  let buffer = Buffer.alloc(0);
  async function take(length) {
    if (!Number.isInteger(length) || length < 1 || length > 65536) invalid();
    const result = Buffer.alloc(length);
    let offset = 0;
    while (offset < length) {
      if (!buffer.length) {
        const next = await iterator.next();
        if (next.done) invalid();
        buffer = next.value;
      }
      const copied = buffer.copy(result, offset);
      buffer = buffer.subarray(copied);
      offset += copied;
    }
    return result;
  }
  let total = 0;
  for (let count = 0; count <= 150000; count++) {
    const length = (await take(4)).readUInt32BE();
    if (!length) {
      if (buffer.length || !(await iterator.next()).done) invalid();
      return;
    }
    const [path, size] = JSON.parse((await take(length)).toString());
    const destination = pathFor(root, path);
    if (!Number.isSafeInteger(size) || size < -1 || (total += Math.max(size, 0)) > maximum) invalid();
    if (size === -1) await mkdir(destination, { mode: 0o700 });
    else {
      const file = await open(destination, 'wx', 0o600);
      try {
        for (let pos = 0; pos < size; pos += 65536) await file.writeFile(await take(Math.min(65536, size - pos)));
      } finally { await file.close(); }
    }
  }
  invalid();
}

async function recoverRestore(profile) {
  const previous = join(profile, '.restore-previous');
  if (!existsSync(previous)) return;
  if (!(await lstat(previous)).isDirectory()) invalid();
  const current = join(profile, 'store');
  if (!existsSync(current)) {
    await validate(previous);
    await rename(previous, current);
    return;
  }
  if (!(await lstat(current)).isDirectory() || !existsSync(join(current, '.restored'))) invalid();
  await validate(current);
  await rm(previous, { recursive: true, force: true });
}

async function inspectArchive(profile, source, pass, version, replace) {
  const magic = signature(version);
  const current = join(profile, 'store');
  if (replace) await validate(current);
  const staging = await mkdtemp(join(profile, replace ? 'restore-' : 'check-'));
  const root = join(staging, 'store');
  const compressed = join(staging, 'snapshot.gz');
  try {
    const file = await open(source, 'r');
    try {
      const stat = await file.stat();
      const header = Buffer.alloc(magic.length + 28);
      const tag = Buffer.alloc(16);
      if (!stat.isFile() || stat.size < header.length + 17 || stat.size > maximum + 512 * 1024 ** 2) invalid();
      await file.read(header, 0, header.length, 0);
      if (!header.subarray(0, magic.length).equals(magic)) invalid();
      await file.read(tag, 0, 16, stat.size - 16);
      const cipher = createDecipheriv('aes-256-gcm', await key(pass, header.subarray(magic.length, -12)), header.subarray(-12));
      cipher.setAAD(header);
      cipher.setAuthTag(tag);
      await pipeline(file.createReadStream({start: header.length, end: stat.size - 17, autoClose: false}),
        cipher, createWriteStream(compressed, { mode: 0o600, flags: 'wx' }));
    } finally { await file.close(); }
    await mkdir(root, { mode: 0o700 });
    await pipeline(createReadStream(compressed), createGunzip(), input => unpack(input, root));
    await validate(root);
    if (!replace) return;
    for (const name of ['pg_ident.conf', 'pg_hba.conf', 'postgresql.conf', 'postgresql.auto.conf'])
      await copyFile(join(current, 'postgres', name), join(root, 'postgres', name));
    await writeFile(join(root, '.restored'), '', { mode: 0o600, flag: 'wx' });
    const previous = join(profile, '.restore-previous');
    if (existsSync(previous)) invalid();
    await rename(current, previous);
    try { await rename(root, current); }
    catch (error) { await rename(previous, current); throw error; }
    await rm(previous, { recursive: true, force: true });
  } finally { await rm(staging, { recursive: true, force: true }); }
}

const restore = (profile, source, pass, version) => inspectArchive(profile, source, pass, version, true);
const verify = (profile, source, pass, version) => inspectArchive(profile, source, pass, version, false);
module.exports = { backup, restore, verify, recoverRestore };
