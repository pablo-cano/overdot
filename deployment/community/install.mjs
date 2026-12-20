import { version } from '../desktop/version.mjs';
import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, lstatSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';

process.umask(0o077);
const [action, config, name, port] = process.argv.slice(2);
if (!config || !['init', 'install', 'up', 'check', 'stop', 'status', 'recover'].includes(action))
  throw Error(
    'Use install <private-path> <new-project> <free-port> or up, check, status, stop, recover <private-path>.',
  );
const root = resolve(config),
  envfile = join(root, 'compose.env');
if (
  !/^[a-zA-Z0-9._/-]+$/u.test(root) ||
  root === '/' ||
  root === process.cwd() ||
  root.startsWith(process.cwd() + '/')
)
  throw Error('Choose a private directory outside the source tree.');
const docker = (args, output = false) =>
  execFileSync('docker', args, {
    stdio: output ? 'pipe' : 'inherit',
    encoding: 'utf8',
    env: { HOME: process.env.HOME, PATH: process.env.PATH, LANG: 'C.UTF-8' },
  });
const fresh = action === 'install' || action === 'init';
if (fresh || action === 'up') console.log('Overdot Community · v' + version);
if (fresh) {
  if (existsSync(root) || !name || !port || !/^[a-z][a-z0-9_-]{2,44}$/u.test(name))
    throw Error('Use a new private directory and project.');
  if (
    docker(['ps', '-aq', '--filter', 'label=com.docker.compose.project=' + name], true).trim() ||
    docker(['volume', 'ls', '-q', '--filter', 'label=com.docker.compose.project=' + name], true).trim()
  )
    throw Error('Choose a new Compose project.');
  execFileSync(process.execPath, ['scripts/community.mjs', 'init', root, name, port], { stdio: 'inherit' });
  const make = () => ({
    accessKeyId: randomBytes(16).toString('hex'),
    secretAccessKey: randomBytes(32).toString('hex'),
  });
  const admin = make(),
    app = make();
  const identity = (name, c, actions) => ({
    name,
    credentials: [{ accessKey: c.accessKeyId, secretKey: c.secretAccessKey }],
    actions,
  });
  const save = (file, data) =>
    writeFileSync(join(root, file), JSON.stringify(data), { mode: 0o600, flag: 'wx' });
  save('object-policy', {
    identities: [
      identity('bootstrap', admin, ['Admin', 'Read', 'Write']),
      identity('application', app, ['Read:overdot', 'Write:overdot']),
    ],
  });
  save('bucket-admin', admin);
  save('object-access', app);
  appendFileSync(envfile, 'OVERDOT_OBJECT_CONFIG=' + root + '\n');
}
for (const f of [
  '',
  'compose.env',
  'installation.json',
  'setup-token',
  'object-policy',
  'object-access',
  'bucket-admin',
]) {
  const path = join(root, f),
    info = lstatSync(path);
  if (
    realpathSync(path) !== path ||
    info.uid !== process.getuid() ||
    info.mode & 0o077 ||
    (f ? !info.isFile() : !info.isDirectory())
  )
    throw Error('Use private, operator-owned configuration.');
}
const {
  project,
  port: webPort,
  installationId,
} = JSON.parse(readFileSync(join(root, 'installation.json'), 'utf8'));
if (
  !/^[a-z][a-z0-9_-]{2,44}$/u.test(project) ||
  !/^[a-f0-9]{64}$/u.test(installationId) ||
  !readFileSync(envfile, 'utf8')
    .split('\n')
    .includes('OVERDOT_INSTALLATION_ID=' + installationId)
)
  throw Error('Wrong installation.');
const files = ['compose.yaml', 'compose.community.yaml', 'compose.community-s3.yaml'];
const compose = (args, output = false) =>
  docker(
    ['compose', '-p', project, '--env-file', envfile, ...files.flatMap((f) => ['-f', f]), ...args],
    output,
  );
compose(['config', '--quiet']);
if (!fresh) {
  const labels = docker(
    [
      'ps',
      '-a',
      '--filter',
      'label=com.docker.compose.project=' + project,
      '--filter',
      'label=com.docker.compose.service=db',
      '--format',
      '{{.Label "overdot.installation.id"}}',
    ],
    true,
  ).trim();
  if (labels && labels !== installationId) throw Error('The active installation has a different identity.');
}
if (action === 'recover') compose(['exec', 'web', 'node', '--import', 'tsx', 'packages/db/src/recover-cli.ts']);
if (action === 'stop') compose(['stop']);
if (action === 'status') compose(['ps']);
if (action === 'install' || action === 'up') {
  compose(['build', 'db', 'web']);
  compose(['up', '-d', '--no-build', '--wait', '--wait-timeout', '170']);
}
if (['install', 'up', 'check'].includes(action)) {
  const url = 'http://127.0.0.1:' + webPort;
  const response = await fetch(url + '/api/health', { redirect: 'error', signal: AbortSignal.timeout(7000) });
  if (
    !response.ok ||
    (await response.json()).status !== 'ready' ||
    !compose(['ps', '--status', 'running', '--services'], true).split('\n').includes('worker')
  )
    throw Error('Community services are not ready.');
  compose([
    'exec',
    '-T',
    'worker',
    'node',
    '--import',
    'tsx',
    '--input-type=module',
    '-e',
    "import {checkStore} from './packages/db/src/storage.ts'; await checkStore()",
  ]);
  console.log(
    'Community ready at ' +
      url +
      ' — register, then open /workspace/setup. Read the one-time token privately from ' +
      join(root, 'setup-token'),
  );
}
