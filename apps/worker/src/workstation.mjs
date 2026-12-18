import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { chmod, mkdir, rm, readdir, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';

const root = process.env.MACHINE_DATA ?? '/data';
const socket = process.env.MACHINE_SOCKET ?? '/run/overdot/computer.sock';
const catalog = {
  desk: fileURLToPath(new URL('./desk.mjs', import.meta.url)),
  ...JSON.parse(process.env.MACHINE_SERVERS ?? '{}'),
};
const clients = new Map();
const servers = Object.keys(catalog).filter((name) => /^[a-z][a-z0-9_-]{0,30}$/u.test(name));
async function start(scope, name) {
  const base = root + '/' + scope + '/' + name;
  await mkdir(base, { recursive: true, mode: 0o700 });
  const executable = catalog[name];
  if (name !== 'desk' && !/^\/opt\/mcp\/[a-zA-Z0-9_-]+\.mjs$/u.test(executable)) throw Error();
  const child = spawn(
    process.execPath,
    [
      '--permission',
      '--allow-fs-read=' + executable,
      '--allow-fs-read=' + base,
      '--allow-fs-write=' + base,
      executable,
    ],
    { cwd: base, env: { HOME: base, LANG: 'C.UTF-8' }, stdio: ['pipe', 'pipe', 'ignore'] },
  );
  let seq = 0;
  const pending = new Map();
  const closed = () => {
    for (const item of pending.values()) {
      clearTimeout(item.timer);
      item.reject(Error());
    }
    pending.clear();
  };
  child.once('error', closed);
  child.once('exit', closed);
  child.stdin.on('error', closed);
  createInterface({ input: child.stdout }).on('line', (line) => {
    try {
      if (line.length > 131072) throw Error();
      const msg = JSON.parse(line),
        item = pending.get(msg.id);
      if (!item || msg.jsonrpc !== '2.0') return;
      clearTimeout(item.timer);
      pending.delete(msg.id);
      if (msg.error) item.reject(Error());
      else item.resolve(msg.result);
    } catch {
      child.kill('SIGKILL');
    }
  });
  function rpc(method, params) {
    return new Promise((resolve, reject) => {
      if (pending.size >= 4 || child.exitCode !== null || child.killed) {
        reject(Error());
        return;
      }
      const id = ++seq,
        timer = setTimeout(() => {
          child.kill('SIGKILL');
          closed();
        }, 5500);
      pending.set(id, { resolve, reject, timer });
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }
  try {
    const init = await rpc('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'overdot', version: '1' },
    });
    if (!init?.capabilities?.tools) throw Error();
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    return { child, rpc, started: Date.now() };
  } catch {
    child.kill('SIGKILL');
    throw Error();
  }
}
async function handle({ scope, name, action, tool, args }) {
  if (!/^[a-f0-9]{64}$/u.test(scope) || !servers.includes(name)) throw Error();
  const key = scope + '/' + name;
  if (!clients.has(key)) {
    if (clients.size >= 16) throw Error();
    const started = start(scope, name);
    clients.set(key, started);
    started.then(
      ({ child }) => {
        child.once('exit', () => clients.delete(key));
      },
      () => clients.delete(key),
    );
  }
  const { rpc, started } = await clients.get(key);
  const response = await rpc('tools/list', {});
  const tools = response.tools.slice(0, 40).map(({ name, description, inputSchema, _meta }) => ({
    description: typeof description === 'string' ? description.slice(0, 400) : undefined,
    name,
    inputSchema,
    uri: _meta?.ui?.resourceUri ?? _meta?.['ui/resourceUri'],
  }));
  if (action === 'list') return { servers, tools, started };
  const chosen = tools.find((t) => t.name === tool);
  if (!chosen || action !== 'call') throw Error();
  const output = await rpc('tools/call', { name: tool, arguments: args });
  if (output.isError) throw Error();
  const text = output.content
    .filter((c) => c.type === 'text')
    .map((c) => c.text)
    .join('\n')
    .slice(0, 22000);
  let html;
  if (typeof chosen.uri === 'string' && chosen.uri.startsWith('ui://')) {
    const resource = await rpc('resources/read', { uri: chosen.uri }).catch(() => null);
    const part = resource?.contents?.find(
      (item) => item.uri === chosen.uri && item.mimeType?.startsWith('text/html'),
    );
    html = part?.text?.slice(0, 24000);
  }
  return { text, html, structured: output.structuredContent };
}
process.umask(0o077);
await rm(socket, { force: true });
const server = createServer((stream) => {
  stream.on('error', () => {});
  stream.setTimeout(10000, () => stream.destroy());
  let input = '',
    done = false;
  stream.setEncoding('utf8');
  stream.on('data', async (chunk) => {
    if (done) return;
    input += chunk;
    if (input.length > 40000) {
      stream.destroy();
      return;
    }
    if (!input.includes('\n')) return;
    done = true;
    try {
      const response = JSON.stringify(await handle(JSON.parse(input)));
      if (response.length > 100000) throw Error();
      stream.end(response);
    } catch {
      stream.end('{}');
    }
  });
});
server.maxConnections = 16;
server.listen(socket);
await once(server, 'listening');
await chmod(socket, 0o600);
for (const scope of await readdir(root)) {
  if (!/^[a-f0-9]{64}$/u.test(scope)) continue;
  try {
    await access(root + '/' + scope + '/desk/.watch');
    await handle({ scope, name: 'desk', action: 'list' });
  } catch {
    continue;
  }
}
