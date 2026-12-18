import { createHash, randomBytes } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, openSync, closeSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { createGunzip } from 'node:zlib';

const [command, selected, third, fourth] = process.argv.slice(2);
const safePath = (value) => {
  const path = resolve(value);
  if (!/^\/[A-Za-z0-9._/-]+$/u.test(path) || path === '/') throw new Error('Use an unambiguous private directory.');
  return path;
};
const safeProject = (value) => /^[a-z][a-z0-9_-]{2,44}$/u.test(value) && !['overdot','overdot_cloud'].includes(value);
const privateDirectory = (path) => {
  const info = statSync(path);
  if (!info.isDirectory() || (info.mode & 0o077) !== 0 || info.uid !== process.getuid?.()) throw new Error('Use a private directory owned by the operator.');
};
const privateWrite = (file, value) => writeFileSync(file, value, { flag: 'wx', mode: 0o600 });
const dbShell = 'export PGPASSWORD="$POSTGRES_PASSWORD"; exec';
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(?:OVERDOT_|COMPOSE_)/u.test(name)));

function docker(args, { input = 'ignore', output = 'pipe', optional = false, timeout = 150_000 } = {}) {
  const result = spawnSync('docker', args, { env, encoding: 'utf8', stdio: [input, output, 'pipe'], timeout });
  if (!optional && (result.error || result.status !== 0)) throw new Error(`Docker operation failed (${args.find((arg) => ['up','exec','run','start','stop','inspect','ls','ps'].includes(arg)) ?? 'command'}). Check service status without printing credentials.`);
  return result;
}

async function sha256(file) {
  const digest = createHash('sha256');
  for await (const chunk of createReadStream(file)) digest.update(chunk);
  return digest.digest('hex');
}

async function validateArchive(path) {
  let partial = Buffer.alloc(0);
  let skip = 0;
  let remained = 0;
  let ended = 0;
  let count = 0;
  const keys = new Set();
  for await (const chunk of createReadStream(path).pipe(createGunzip())) {
    partial = Buffer.concat([partial, chunk]);
    while (partial.length) {
      if (skip) { const take = Math.min(skip, partial.length); partial = partial.subarray(take); skip -= take; continue; }
      if (partial.length < 512) break;
      const head = partial.subarray(0, 512);
      partial = partial.subarray(512);
      if (head.every((byte) => byte === 0)) { ended++; if (++remained > 128) throw new Error('Unexpected artifact archive padding.'); continue; }
      if (ended || ++count > 100_000 || head.toString('ascii',257,262) !== 'ustar') throw new Error('Invalid artifact archive.');
      const filename = head.subarray(0, 100).toString('utf8').replace(/\0.*$/su, '');
      const length = head.subarray(124, 136).toString('ascii').replace(/[\0 ]/gu, '');
      const size = /^[0-7]+$/u.test(length) ? Number.parseInt(length, 8) : NaN;
      const type = head[156];
      const expected = [...head].reduce((sum, byte, index) => sum + (index >= 148 && index < 156 ? 32 : byte), 0);
      const claimed = Number.parseInt(head.subarray(148, 156).toString('ascii').replace(/[\0 ]/gu, ''), 8);
      if ((filename !== './' || type !== 53 || size !== 0) && (!/^\.\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(filename) || (type !== 0 && type !== 48) || !(size >= 1 && size <= 4_194_304))) throw new Error('Archive contains an unapproved object.');
      if (expected !== claimed || keys.has(filename) || head.subarray(345, 500).some((byte) => byte !== 0)) throw new Error('Archive contains invalid or repeated headers.');
      keys.add(filename);
      skip = Math.ceil(size / 512) * 512;
    }
  }
  if (partial.length || skip || ended < 2 || !keys.has('./')) throw new Error('Artifact archive is incomplete.');
  return keys.size - 1;
}

function deployment(root) {
  const metadata = JSON.parse(readFileSync(join(root, 'installation.json'), 'utf8'));
  if (!safeProject(metadata.project) || !Number.isInteger(metadata.port) || metadata.port < 1024 || metadata.port > 65535 || [3210,3211,3212].includes(metadata.port)) throw new Error('Invalid Community deployment identity.');
  if (existsSync(join(root,'object-policy'))) throw new Error('Use the paired S3 backup and restore procedure in docs/deployment/backups.md.');
  const prefix = ['compose','-p',metadata.project,'--env-file',join(root,'compose.env'),'-f','compose.yaml','-f','compose.community.yaml'];
  return { ...metadata, prefix, compose: (args, opts) => docker([...prefix, ...args], opts) };
}

async function main() {
  if (!selected || !third || !['init','backup','restore'].includes(command)) throw new Error('Use init <config-directory> <project> <port>, backup <config-directory> <new-backup-directory>, or restore <fresh-config-directory> <backup-directory>.');
  const root = safePath(selected);
  if (command === 'init') {
    const port = Number(fourth);
    if (!safeProject(third) || !/^\d{4,5}$/u.test(fourth ?? '') || port < 1024 || port > 65535 || [3210,3211,3212,3213].includes(port) || process.getuid?.() !== 1000) throw new Error('Use a new Community project name, a free loopback port outside 3210–3213, and a Compose operator with UID 1000.');
    mkdirSync(root, { mode: 0o700, recursive: true }); privateDirectory(root);
    if (['compose.env','installation.json','setup-token'].some((name) => existsSync(join(root,name)))) throw new Error('Existing configuration is never overwritten.');
    const generated = () => randomBytes(32).toString('hex');
    const password = generated();
    const installationId = generated();
    const envfile = {
      OVERDOT_INSTALLATION_ID: installationId, OVERDOT_COMMUNITY_COOKIE_ID: installationId,
      OVERDOT_WEB_PORT: port, OVERDOT_APP_URL: `http://127.0.0.1:${port}`, OVERDOT_AUTH_SECRET: generated(),
      OVERDOT_DB_ADMIN_PASSWORD: generated(), OVERDOT_DB_PASSWORD: password, OVERDOT_DATABASE_URL: `postgresql://overdot_app:${password}@db:5432/overdot`,
      OVERDOT_SETUP_TOKEN_HOST_FILE: join(root,'setup-token'), OVERDOT_APP_IMAGE: `${third}-app:local`, OVERDOT_POSTGRES_IMAGE: `${third}-postgres:local`,
      OVERDOT_ENABLE_WEB_RESEARCH: 0,
    };
    privateWrite(join(root,'setup-token'), `${generated()}\n`);
    privateWrite(join(root,'compose.env'), Object.entries(envfile).map(([name,value]) => `${name}=${value}`).join('\n') + '\n');
    privateWrite(join(root,'installation.json'), JSON.stringify({ project: third, port, installationId }) + '\n');
    console.info(`Created private configuration for ${third} on http://127.0.0.1:${port}. No keys were printed.`);
    return;
  }
  privateDirectory(root);
  const { compose, project } = deployment(root);
  const backup = safePath(third);
  const database = join(backup,'postgres.dump');
  const objects = join(backup,'objects.tar.gz');
  const manifest = join(backup,'manifest.json');
  if (command === 'backup') {
    mkdirSync(backup, { mode: 0o700 }); privateDirectory(backup);
    const current = compose(['ps','--services','--status','running']).stdout.trim().split('\n');
    const restart = ['web','worker'].filter((service) => current.includes(service));
    if (!current.includes('db')) throw new Error('Start the database before backing up.');
    try {
      if (restart.length) compose(['stop',...restart]);
      let fd = openSync(database,'wx',0o600);
      try { compose(['exec','-T','db','sh','-ceu',`${dbShell} pg_dump -h 127.0.0.1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc`], { output: fd }); }
      finally { closeSync(fd); }
      fd = openSync(objects,'wx',0o600);
      try { compose(['run','--rm','--no-deps','-T','web','tar','-czf','-','--format=ustar','-C','/home/node/overdot-storage','.'], { output: fd }); }
      finally { closeSync(fd); }
      fd = openSync(database,'r');
      try { compose(['exec','-T','db','pg_restore','--file=/dev/null'], { input: fd }); }
      finally { closeSync(fd); }
      const count = await validateArchive(objects);
      privateWrite(manifest, JSON.stringify({ version: 1, postgresSha256: await sha256(database), objectsSha256: await sha256(objects), count }, null, 2) + '\n');
      console.info(JSON.stringify({ operation: 'backup', verifiedArchive: true, objects: count }));
    } finally { if (restart.length) compose(['start',...restart]); }
  } else {
    privateDirectory(backup);
    const expected = JSON.parse(readFileSync(manifest, 'utf8'));
    if (expected.version !== 1 || expected.postgresSha256 !== await sha256(database) || expected.objectsSha256 !== await sha256(objects) || expected.count !== await validateArchive(objects)) throw new Error('Backup integrity validation failed.');
    if (compose(['ps','-aq']).stdout.trim() || ['database','artifacts'].some((name) => docker(['volume','inspect',`${project}_${name}`], { optional: true }).status === 0)) throw new Error('Restore requires a new Compose project without containers or volumes.');
    compose(['build','db','web']);
    compose(['up','-d','--wait','db']);
    let fd = openSync(database,'r');
    try { compose(['exec','-T','db','sh','-ceu',`${dbShell} pg_restore -h 127.0.0.1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" --exit-on-error`], { input: fd }); }
    finally { closeSync(fd); }
    fd = openSync(objects,'r');
    try { compose(['run','--rm','--no-deps','-T','web','tar','-xzf','-','--no-same-owner','--no-overwrite-dir','-C','/home/node/overdot-storage'], { input: fd }); }
    finally { closeSync(fd); }
    compose(['up','-d','--wait']);
    console.info(JSON.stringify({ operation: 'restore', restoredObjects: expected.count, reusedVolumes: false }));
  }
}

try { await main(); }
catch (error) { console.error(error instanceof Error ? error.message : 'Community operation failed.'); process.exitCode = 1; }
