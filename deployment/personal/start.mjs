import { fork } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const env = process.env;
const root = import.meta.dirname;
const workerRoot = join(root, 'worker');
const children = new Set();
const mode = env.OVERDOT_DATABASE_MODE || 'connect';
const serveTasks = mode !== 'connect' || env.OVERDOT_RUN_WORKER === '1';
const shared = {
  OVERDOT_DATABASE_MODE: mode, OVERDOT_DATABASE_CA: env.OVERDOT_DATABASE_CA, OVERDOT_PERSONAL_ID: env.OVERDOT_PERSONAL_ID,
  HOME: '/tmp', PATH: '/usr/local/bin:/usr/bin:/bin', LANG: 'C.UTF-8', NODE_ENV: 'production',
  OVERDOT_DEPLOYMENT: 'community', OVERDOT_RUNTIME: 'personal', OVERDOT_STORAGE: 'postgres',
  OVERDOT_DATABASE_URL: env.OVERDOT_DATABASE_URL || env.DATABASE_URL, NEXT_TELEMETRY_DISABLED: '1',
};
const web = {
  ...shared, PORT: env.PORT || '3000', HOSTNAME: '0.0.0.0',
  OVERDOT_PERSONAL_LOOPBACK: env.OVERDOT_PERSONAL_LOOPBACK,
  OVERDOT_AUTH_SECRET: env.OVERDOT_AUTH_SECRET, OVERDOT_OWNER_CODE: env.OVERDOT_OWNER_CODE,
  OVERDOT_APP_URL: env.OVERDOT_APP_URL || env.RENDER_EXTERNAL_URL ||
    (env.RAILWAY_PUBLIC_DOMAIN ? 'https://' + env.RAILWAY_PUBLIC_DOMAIN : undefined),
};
const worker = {
  ...shared, OVERDOT_SETUP_ONLY: '1', OPENAI_AGENTS_DONT_LOG_MODEL_DATA: '1', OPENAI_AGENTS_DONT_LOG_TOOL_DATA: '1',
  OVERDOT_TASK_GLOBAL_LIMIT: '1', OVERDOT_TASK_LOCAL_LIMIT: '1', OVERDOT_TASK_ACCOUNT_LIMIT: '1',
};
for (const provider of ['OPENAI', 'ANTHROPIC', 'GOOGLE', 'XAI', 'OPENROUTER']) {
  const name = 'OVERDOT_' + provider + '_API_KEY';
  if (env[name]) worker[name] = env[name];
}

let stopping = false;
let heartbeat;
async function stop(code) {
  if (stopping) return;
  stopping = true;
  clearInterval(heartbeat);
  const remaining = [...children];
  const exited = remaining.map(child => once(child, 'exit').catch(() => {}));
  for (const child of remaining) child.kill('SIGTERM');
  await Promise.race([Promise.all(exited), delay(12000, null, { ref: false })]);
  for (const child of children) child.kill('SIGKILL');
  process.exit(code);
}

function spawn(file, cwd, environment, args, monitor = true) {
  const child = fork(file, [], { cwd, env: environment, execArgv: args });
  children.add(child);
  child.once('error', () => stop(1));
  child.once('exit', () => {
    children.delete(child);
    if (monitor) stop(1);
  });
  return child;
}

process.on('SIGTERM', () => stop(0));
process.on('SIGINT', () => stop(0));
async function start() {
  const loader = ['--import', 'tsx'];
  for (let attempt = 1; attempt <= 4; attempt++) {
    const init = spawn(join(workerRoot, 'node_modules/@overdot/db/src/personal-start.ts'), workerRoot, web, loader, false);
    init.on('message', data => {
      if (typeof data?.id !== 'string') return;
      web.OVERDOT_PERSONAL_ID = worker.OVERDOT_PERSONAL_ID = data.id;
    });
    const [code] = await once(init, 'exit');
    if (stopping) return;
    if (code === 0) break;
    if (attempt === 4) return stop(1);
    await delay(2500);
    if (stopping) return;
  }
  if (serveTasks) {
    let last = Date.now();
    const tasks = spawn(join(workerRoot, 'src/index.ts'), workerRoot, worker, ['--max-old-space-size=150', ...loader]);
    tasks.on('message', data => { if (data === 'ready') last = Date.now(); });
    heartbeat = setInterval(() => { if (Date.now() - last > 65000) stop(1); }, 10000);
    await once(tasks, 'message');
    if (stopping) return;
  }
  const dir = join(root, 'web/apps/web');
  spawn(join(dir, 'server.js'), dir, web, ['--max-old-space-size=160']);
}
start().catch(() => stop(1));
