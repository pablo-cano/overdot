import { setTimeout as delay } from 'node:timers/promises';
import {
  schedule,
  ApiFailure,
  localOrSecure,
  type ClientOptions,
  type RequestOptions,
  apiTransport,
} from '@overdot/core/api-client';
import { statusStream, operations, type Output } from '@overdot/core/v1';

type Read = 'get_task' | 'get_workflow_status';
export type WaitOptions = RequestOptions & { intervalMs?: number; stream?: boolean; cursor?: string };
export function timeout(options: WaitOptions) {
  const end = AbortSignal.timeout(options.timeoutMs ?? 120000);
  return options.signal ? AbortSignal.any([options.signal, end]) : end;
}
export async function* watch<K extends Read>(
  config: ClientOptions,
  request: ReturnType<typeof apiTransport>,
  name: K,
  id: string,
  options: WaitOptions = {},
): AsyncGenerator<{ cursor: string; data: Output<K> & Partial<import('@overdot/core/v1').StreamStatus> }> {
  const signal = timeout(options);
  const op = operations[name];
  const input = op.input.parse({ id });
  const url = localOrSecure(config.baseUrl) + '/api/v1/' + op.path.replace('{id}', input.id);
  let cursor = options.cursor ?? '',
    previous = '',
    attempt = 0;
  const terminal = (s: string) => ['completed', 'failed', 'cancelled', 'stopped', 'done'].includes(s);
  if (options.stream !== false) {
    for (let n = 0; n < 2; n++) {
      try {
        const slot = await schedule(config, 2, signal);
        const reply = await fetch(url, {
          headers: {
            authorization: 'Bearer ' + config.apiKey,
            accept: 'text/event-stream',
            ...(cursor && { 'last-event-id': cursor }),
          },
          signal,
          redirect: 'error',
          cache: 'no-store',
        })
          .then((r) => {
            slot.observe(r);
            return r;
          })
          .finally(slot.release);
        if (reply.status === 401 || reply.status === 403 || reply.status === 404) {
          await reply.body?.cancel();
          throw new ApiFailure(reply.status, 'accessDenied');
        }
        if (!reply.ok || !reply.headers.get('content-type')?.startsWith('text/event-stream') || !reply.body) {
          await reply.body?.cancel();

          break;
        }
        const reader = reply.body.pipeThrough(new TextDecoderStream()).getReader();
        try {
          let buffer = '';
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += value;
            if (buffer.length > 65536) throw new ApiFailure(502, 'oversizeEvent');
            let boundary;
            while ((boundary = buffer.indexOf('\n\n')) >= 0) {
              const event = buffer.slice(0, boundary);
              buffer = buffer.slice(boundary + 2);
              if (event.startsWith(':')) continue;
              const match = event.match(/^id: ([a-f0-9]{64})\nevent: status\ndata: (.+)$/);
              if (!match) throw new ApiFailure(502, 'invalidEvent');
              const decoded = statusStream.parse(JSON.parse(match[2]!));
              const data = { ...decoded, ...op.output.strip().parse(decoded) } as Output<K>;
              if (data.id !== id) throw new ApiFailure(502, 'invalidEvent');
              cursor = match[1]!;
              previous = JSON.stringify(data);
              yield { cursor, data };
              if (terminal(data.state)) return;
            }
          }
        } finally {
          await reader.cancel().catch(() => undefined);
        }
      } catch (error) {
        signal.throwIfAborted();
        if (!(error instanceof TypeError)) throw error;
      }
      await delay(400 + Math.random() * 600, undefined, { signal });
    }
  }
  for (;;) {
    const data = await request(name, input as import('@overdot/core/v1').Input<K>, { ...options, signal });
    const current = JSON.stringify(data);
    if (current !== previous) {
      previous = current;
      attempt = 0;
      yield { data, cursor: '' };
    }
    if (terminal(data.state)) return;
    const interval = Math.min(15000, Math.max(1200, options.intervalMs ?? 2000) * 1.5 ** attempt++);
    await delay(interval * (1 + Math.random() * 0.2), undefined, { signal });
  }
}
