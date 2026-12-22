import { artifactLimits } from '@overdot/core';
import { configuredStore } from '@overdot/db';
import { artifactRepository } from '@overdot/db/workspace';
import { getDatabase } from './context';

export async function readUpload(request: Request, maximum:number=artifactLimits.bytes) {
  const length = request.headers.get('content-length');
  if ((length && (!/^\d{1,8}$/u.test(length) || Number(length) > maximum)) || request.headers.get('content-type')?.split(';')[0] !== 'application/octet-stream') return undefined;
  const stream = request.body?.getReader();
  if (!stream) return undefined;
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]);
  const cancel = () => { void stream.cancel().catch(() => undefined); };
  signal.addEventListener('abort', cancel, { once: true });
  let bytes = 0;
  const chunks: Buffer[] = [];
  try {
    for (;;) {
      signal.throwIfAborted();
      const part = await stream.read();
      if (part.done) break;
      bytes += part.value.byteLength;
      if (bytes > maximum) { await stream.cancel(); return undefined; }
      chunks.push(Buffer.from(part.value));
    }
    return signal.aborted || !bytes || (length && bytes !== Number(length)) ? undefined : Buffer.concat(chunks, bytes);
  } catch { return undefined; }
  finally { signal.removeEventListener('abort', cancel); stream.releaseLock(); }
}

export function filesFor(ownerId: string) {
  return artifactRepository(getDatabase(), ownerId, configuredStore());
}
