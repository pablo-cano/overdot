import { setTimeout as delay } from 'node:timers/promises';
import { type TurnSnapshot, isActive } from '@overdot/core';

export function streamSnapshots<Snapshot>(first: Snapshot, lookup: () => Promise<Snapshot | undefined>, active: (snapshot: Snapshot) => boolean, requestSignal: AbortSignal, pollMs = 110) {
  const encoder = new TextEncoder();
  const lifetime = new AbortController();
  const signal = AbortSignal.any([requestSignal, lifetime.signal, AbortSignal.timeout(12_000)]);
  let previous = '';
  let initial: Snapshot | undefined = first;
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        while (!signal.aborted) {
          const next = initial ?? await lookup();
          initial = undefined;
          if (!next || signal.aborted) break;
          const serialized = JSON.stringify(next);
          if (serialized !== previous) {
            previous = serialized;
            controller.enqueue(encoder.encode(`${serialized}\n`));
            if (!active(next)) controller.close();
            return;
          }
          await delay(pollMs, undefined, { signal });
        }
      } catch {
        if (!signal.aborted) console.error(JSON.stringify({ event: 'snapshot_stream_interrupted' }));
      }
      if (!lifetime.signal.aborted) controller.close();
    },
    cancel() { lifetime.abort(); },
  });
  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'private, no-store, no-transform',
      'X-Accel-Buffering': 'no',
    },
  });
}

export function streamTurn(first: TurnSnapshot, lookup: () => Promise<TurnSnapshot | undefined>, requestSignal: AbortSignal) {
  return streamSnapshots(first, lookup, (turn) => isActive(turn.state), requestSignal);
}
