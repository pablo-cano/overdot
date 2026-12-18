import { type TurnSnapshot, isActive, turnSnapshotSchema } from '@overdot/core';
import type { ZodType } from 'zod';

export async function readSnapshotStream<Snapshot extends { id: string }>(options: {
  path: string;
  id: string;
  signal: AbortSignal;
  accept: ZodType<Snapshot>;
  active: (snapshot: Snapshot) => boolean;
  receive: (snapshot: Snapshot) => void;
  limit: number;
}): Promise<boolean> {
  const { path, id, signal, accept, active, receive, limit } = options;
  const response = await fetch(path, { cache: 'no-store', signal });
  if (!response.ok || !response.body) throw new Error('Snapshot stream is unavailable.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let remainder = '';
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) return false;
      remainder += decoder.decode(chunk.value, { stream: true });
      let separator = remainder.indexOf('\n');
      while (separator !== -1) {
        if (separator > limit) throw new Error('Snapshot exceeded its size limit.');
        const snapshot = accept.parse(JSON.parse(remainder.slice(0, separator)));
        if (snapshot.id !== id) throw new Error('Unexpected resource in stream.');
        remainder = remainder.slice(separator + 1);
        receive(snapshot);
        if (!active(snapshot)) return true;
        separator = remainder.indexOf('\n');
      }
      if (remainder.length > limit) throw new Error('Snapshot exceeded its size limit.');
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

export function readTurnStream(path: string, id: string, signal: AbortSignal, receive: (snapshot: TurnSnapshot) => void) {
  return readSnapshotStream({ path, id, signal, accept: turnSnapshotSchema, active: (turn) => isActive(turn.state), receive, limit: 100_000 });
}
