const http = require('node:http');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const dir = __dirname;
process.chdir(dir);
const { config } = JSON.parse(readFileSync(resolve(dir, '.next/required-server-files.json'), 'utf8'));
config.outputFileTracingRoot = resolve(dir, '../..');
config.repoRoot = config.outputFileTracingRoot;
if (config.turbopack) config.turbopack.root = config.outputFileTracingRoot;
process.env.__NEXT_PRIVATE_STANDALONE_CONFIG = JSON.stringify(config);
require('next');
const { getRequestHandlers } = require('next/dist/server/lib/start-server');

async function serve() {
  const port = Number(new URL(process.env.OVERDOT_APP_URL).port);
  const server = http.createServer((request, response) => {
    Promise.resolve(handlers.requestHandler(request, response)).catch(() => response.destroy());
  });
  const handlers = await getRequestHandlers({ dir, port, hostname: '127.0.0.1', server, isDev: false });
  server.listen(process.env.OVERDOT_WEB_SOCKET, () => process.send('ready'));
  function stop() {
    server.close(() => process.exit(0));
    server.closeAllConnections();
  }
  process.once('SIGTERM', stop);
  process.once('disconnect', stop);
  if (!process.connected) stop();
}
serve().catch(() => process.exit(1));
