import { execFile, fork } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { get } from 'node:http';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { assertPrivate, localDatabase } from './database.mjs';

process.umask(0o077);
const runtime = import.meta.dirname;
const workerDir = join(runtime, 'worker');
const children = new Set();
const socket = await mkdtemp('/tmp/overdot-');
const db = localDatabase(runtime, process.env.PROFILE, socket);
const webSocket = join(socket, 'web.sock');
const send = data => { if (process.connected) process.send(data); };
let heartbeat = 0;
let stage = 'database';
let stopping = false;
let startup;
let monitor;

function progress(value) {
  stage = value;
  send({ stage });
  if (stopping) throw Error('Stopped');
}

function service(name, file, options) {
  return new Promise((resolve, reject) => {
    const child = fork(file, [], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'], ...options });
    children.add(child);
    const timeout = setTimeout(() => reject(Error('Startup timeout')), 35000);
    child.on('message', data => {
      if (data !== 'ready') return;
      if (name === 'worker') heartbeat = Date.now();
      clearTimeout(timeout);
      resolve();
    });
    child.on('error', reject);
    child.once('exit', () => {
      children.delete(child);
      clearTimeout(timeout);
      reject(Error('Service stopped'));
      if (!stopping) shutdown(name);
    });
  });
}

function webReady(origin) {
  return new Promise((resolve, reject) => {
    const req = get({ socketPath: webSocket, path: '/api/health', headers: { host: new URL(origin).host },
      signal: AbortSignal.timeout(10000) }, response => {
      response.resume();
      if (response.statusCode === 200) resolve();
      else reject(Error('Web unavailable'));
    });
    req.on('error', reject);
  });
}

async function start({ origin, secret, ownerKey, remember, credentials }) {
  progress('database');
  await assertPrivate(process.env.PROFILE);
  const settings = await db.open();
  const env = {
    PATH: '/usr/bin:/bin', HOME: socket, TMPDIR: socket, LANG: 'C.UTF-8',
    NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1', OVERDOT_DEPLOYMENT: 'community',
    OVERDOT_RUNTIME: 'desktop', ...settings,
  };
  const exec = promisify(execFile);
  await exec(process.execPath, ['--import', 'tsx', 'node_modules/@overdot/db/src/migrate-cli.ts'],
    { cwd: workerDir, env, timeout: 60000 });
  progress('files');
  await exec(process.execPath, ['--import', 'tsx', '--input-type=module', '-e',
    "import { checkStore } from './node_modules/@overdot/db/src/storage.ts'; await checkStore()"],
    { cwd: workerDir, env, timeout: 20000 });
  progress('web');
  await service('web', join(runtime, 'web/apps/web/desktop.cjs'), {
    env: { ...env, OVERDOT_APP_URL: origin, OVERDOT_AUTH_SECRET: secret, OVERDOT_DESKTOP_KEY: ownerKey,
      OVERDOT_REMEMBER: remember ? '1' : '0', OVERDOT_WEB_SOCKET: webSocket },
  });
  await webReady(origin);
  progress('worker');
  await service('worker', join(workerDir, 'src/index.ts'), {
    cwd: workerDir, execArgv: ['--import', 'tsx'],
    env: { ...env, ...credentials, OVERDOT_SETUP_ONLY: '1', OPENAI_AGENTS_DONT_LOG_MODEL_DATA: '1', OPENAI_AGENTS_DONT_LOG_TOOL_DATA: '1' },
  });
  if (stopping) return;
  send({ stage: 'ready', webSocket });
  let checking = false;
  let lastCheck = Date.now();
  monitor = setInterval(async () => {
    if (checking || stopping) return;
    const now = Date.now();
    if (now - lastCheck > 20000) heartbeat = now;
    lastCheck = now;
    if (now - heartbeat > 30000) return shutdown('worker');
    checking = true;
    try { await webReady(origin); }
    catch { shutdown('web'); }
    finally { checking = false; }
  }, 10000);
}

async function shutdown(failure) {
  if (stopping) return;
  stopping = true;
  clearInterval(monitor);
  if (failure) send({ failure });
  await startup?.catch(() => {});
  for (const child of [...children].reverse()) {
    if (child.exitCode !== null || child.signalCode !== null) continue;
    const exited = once(child, 'exit').catch(() => {});
    if (child.connected) child.disconnect();
    else child.kill('SIGTERM');
    await Promise.race([exited, delay(12000, null, { ref: false })]);
    if (children.has(child)) {
      send({ failure: 'closing' });
      child.kill('SIGKILL');
      await exited;
    }
  }
  try {
    await db.stop();
    await rm(socket, { recursive: true, force: true });
  } catch {
    send({ failure: 'database' });
    process.exit(1);
  }
  process.exit(failure ? 1 : 0);
}

process.once('disconnect', () => shutdown());
process.once('SIGTERM', () => shutdown());
process.on('message', message => {
  if (message === 'stop') return shutdown();
  if (message === 'empty') return db.empty().then(empty => send({ empty }), () => send({ empty: false }));
  if (message === 'busy') return db.busy().then(busy => send({ busy }), () => send({ busy: true }));
  if (!startup && !stopping) {
    startup = start(message);
    startup.catch(() => shutdown(stage));
  }
});
