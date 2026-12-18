import { apiRead, type Connector } from '@overdot/core';
import { publicMcpRequest } from '@overdot/agents/remote-mcp';

export async function readApi(
  manual: NonNullable<Connector['manual']>,
  secret: string | undefined,
  stop: AbortSignal,
  transport = publicMcpRequest,
) {
  const op = apiRead.parse({ url: manual.url, tool: manual.tool, query: JSON.parse(manual.parameters ?? '{}') });
  const url = new URL(op.url);
  const headers = new Headers({ accept: 'application/json' });
  if (secret) headers.set('authorization', 'Bearer ' + secret);
  for (const [k, v] of Object.entries(op.query)) url.searchParams.set(k, v);
  const res = await transport(url, headers, { method: 'GET' }, AbortSignal.any([stop, AbortSignal.timeout(8000)]));
  if (!res.ok || !res.body || !/^application\/(?:[\w.-]+\+)?json\b/iu.test(res.headers.get('content-type') ?? ''))
    throw Error('Expected JSON');
  const reader = res.body.getReader(),
    pieces: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 256000) {
      await reader.cancel();
      throw Error('Limit');
    }
    pieces.push(value);
  }
  const clean = JSON.parse(Buffer.concat(pieces).toString('utf8'), (k, v) =>
    /secret|token|password|api[-_]?key|authorization|cookie/iu.test(k) ? undefined : v,
  );
  const body = JSON.stringify(clean);
  if (!body || (secret && body.includes(secret))) throw Error('Invalid reading');
  return {
    tools: [op.tool],
    reading: body.length > 1250 ? body.slice(0, 1249).replace(/\p{Cs}/gu, '') + '…' : body,
    discovered: [],
  };
}
