import { idSchema } from '@overdot/core';
import { acceptHook } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, json, readJson } from '@/server/http';

export async function POST(request: Request) {
  const key = request.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/u)?.[1];
  const id = idSchema.safeParse(request.headers.get('idempotency-key'));
  if (!id.success || !key) return apiError('forbidden');
  try {
    const data = request.body ? await readJson(request) : {};
    if (data === undefined) return apiError('invalid');
    const result = await acceptHook(getDatabase(), key, id.data, data);
    if (result === 'invalid') return apiError('invalid');
    if (result === 'filtered') return json({ received: true, filtered: true }, 202);
    return result ? json({ received: true }, 202) : apiError('forbidden');
  } catch {
    return apiError('unexpected');
  }
}
