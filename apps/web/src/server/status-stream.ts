import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
const clients = new Map<string, number>();
type Snapshot = { status: number; data: unknown };
export function streamSnapshots(request: Request, first: Snapshot, next: () => Promise<Snapshot>) {
  const key = createHash('sha256')
    .update(request.headers.get('authorization') ?? '')
    .digest('hex');
  if ((clients.get(key) ?? 0) >= 6 || clients.size >= 256)
    return Response.json({ error: 'busy' }, { status: 429, headers: { 'retry-after': '3' } });
  clients.set(key, (clients.get(key) ?? 0) + 1);
  const stop = new AbortController();
  const signal = AbortSignal.any([request.signal, stop.signal]);
  const encode = new TextEncoder();
  let cursor = request.headers.get('last-event-id');
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        let snapshot = first;
        for (let i = 0; i < 10 && !signal.aborted; i++) {
          if (i) snapshot = await next();
          if (signal.aborted || snapshot.status !== 200) break;
          const data = JSON.stringify(snapshot.data);
          const id = createHash('sha256').update(data).digest('hex');
          const state = (snapshot.data as { state: string }).state;
          const terminal = ['completed', 'failed', 'cancelled', 'done', 'stopped'].includes(state);
          if ((controller.desiredSize ?? 0) > 0) {
            const changed = cursor !== id || terminal;
            controller.enqueue(
              encode.encode(
                changed ? 'id: ' + id + '\nevent: status\ndata: ' + data + '\n\n' : ': heartbeat\n\n',
              ),
            );
            cursor = id;
            if (terminal) break;
          } else break;
          await delay(2500, undefined, { signal });
        }
        if (!stop.signal.aborted) controller.close();
      } catch {
        if (!stop.signal.aborted) controller.error(new Error('Stream closed'));
      } finally {
        const count = (clients.get(key) ?? 1) - 1;
        if (count) clients.set(key, count);
        else clients.delete(key);
      }
    },
    cancel() {
      stop.abort();
    },
  });
  return new Response(body, {
    headers: {
      'content-type': 'text/event-stream',
      'cache-control': 'private, no-store, no-transform',
      'x-accel-buffering': 'no',
    },
  });
}
