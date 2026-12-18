import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import { isIPv4 } from 'node:net';
import { Readable } from 'node:stream';

export function publicMcpAddress(ip: string) {
  if (!isIPv4(ip)) return false;
  const [a, b, c] = ip.split('.').map(Number) as [number, number, number, number];
  return (
    a !== 0 &&
    a !== 10 &&
    a !== 127 &&
    a < 224 &&
    !(a === 100 && b >= 64 && b <= 127) &&
    !(a === 169 && b === 254) &&
    !(a === 172 && b >= 16 && b <= 31) &&
    !(a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99))) &&
    !(a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) &&
    !(a === 203 && b === 0 && c === 113) &&
    ip !== '168.63.129.16'
  );
}

export async function publicMcpRequest(target: URL, headers: Headers, init: RequestInit, signal: AbortSignal,browser:boolean|'login'=false) {
  if (target.protocol !== 'https:' || target.port || target.username || target.password || target.hash)
    throw new Error('Invalid MCP origin');
  const records = await lookup(target.hostname, { all: true, family: 4 });
  const first = records[0];
  if (!first || records.some((r) => !publicMcpAddress(r.address))) throw new Error('Invalid MCP address');
  signal.throwIfAborted();
  const body = init.body;
  if (body != null && typeof body !== 'string') throw new Error('Invalid request');
  return new Promise<Response>((resolve, reject) => {
    const req = request(
      {
        host: first.address,
        servername: target.hostname,
        port: 443,
        path: target.pathname + target.search,
        method: init.method ?? 'GET',
        agent: false,
        signal,
        headers: { ...Object.fromEntries(headers), host: target.host, 'accept-encoding': 'identity' },
      },
      (res) => {
        const status = res.statusCode ?? 500;
        if(browser==='login'&&[302,303].includes(status)&&res.headers.location){
          const output=new Headers({location:res.headers.location});
          for(const value of res.headers['set-cookie']??[])output.append('set-cookie',value);
          res.destroy();
          resolve(new Response(null,{status,headers:output}));
          return;
        }
        if ((status >= 300 && status < 400) || status === 401 || status === 403) {
          res.destroy();
          reject(new Error(status === 401 || status === 403 ? 'MCP authentication' : 'Redirect blocked'));
          return;
        }
        const output = new Headers();
        for (const field of ['content-type', 'mcp-session-id', 'mcp-protocol-version']) {
          const value = res.headers[field];
          if (typeof value === 'string') output.set(field, value);
        }
        if(browser)for(const value of res.headers['set-cookie']??[])output.append('set-cookie',value);
        if (status === 204 || status === 205) {
          res.resume();
          resolve(new Response(null, { status, headers: output }));
          return;
        }
        resolve(new Response(Readable.toWeb(res) as ReadableStream<Uint8Array>, { status, headers: output }));
      },
    );
    req.on('error', reject);
    req.end(body ?? undefined);
  });
}
