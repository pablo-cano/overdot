const { createServer, request } = require('node:http');
const { timingSafeEqual } = require('node:crypto');

function bind(server, port) {
  return new Promise((resolve, reject) => {
    function failed(error) {
      server.off('listening', listening);
      reject(error);
    }
    function listening() {
      server.off('error', failed);
      resolve(server.address().port);
    }
    server.once('listening', listening);
    server.once('error', failed);
    server.listen(port, '127.0.0.1');
  });
}

async function gateway(preferred, capability, ownerKey) {
  let socketPath;
  let origin;
  const server = createServer((incoming, outgoing) => {
    const { headers, url, method } = incoming;
    const token = headers['x-overdot-desktop'];
    if (!socketPath || !url.startsWith('/') || url.startsWith('//') ||
        'http://' + headers.host !== origin || !/^[a-f0-9]{64}$/u.test(token ?? '') ||
        !timingSafeEqual(Buffer.from(capability), Buffer.from(token)) ||
        (headers.origin && headers.origin !== origin) ||
        (!['GET', 'HEAD'].includes(method) && headers.origin !== origin)) {
      outgoing.writeHead(403, { connection: 'close' }).end();
      return;
    }
    const clean = Object.fromEntries(Object.entries(headers).filter(([name]) =>
      !/^(?:x-overdot-(desktop|owner)|forwarded|x-forwarded-.*|connection|proxy-.*|upgrade|x-middleware-.*)$/iu.test(name)));
    if (method === 'POST' && url === '/api/desktop/owner') clean['x-overdot-owner'] = ownerKey;
    const upstream = request({ socketPath, path: url, method, headers: clean }, response => {
      const policy = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'";
      outgoing.writeHead(response.statusCode, { ...response.headers, 'content-security-policy': policy });
      response.on('error', () => outgoing.destroy());
      response.pipe(outgoing);
    });
    outgoing.on('close', () => upstream.destroy());
    incoming.on('error', () => upstream.destroy());
    upstream.on('error', () => {
      if (!outgoing.headersSent) outgoing.writeHead(503);
      outgoing.end();
    });
    incoming.pipe(upstream);
  });
  server.on('upgrade', (_req, socket) => socket.destroy());
  let port;
  try { port = await bind(server, preferred); }
  catch (error) {
    if (error.code !== 'EADDRINUSE') throw error;
    port = await bind(server, 0);
  }
  origin = 'http://127.0.0.1:' + port;
  return {
    origin, port,
    connect(path) { socketPath = path; },
    close() {
      socketPath = undefined;
      server.close();
      server.closeAllConnections();
    },
  };
}

module.exports = { gateway };
