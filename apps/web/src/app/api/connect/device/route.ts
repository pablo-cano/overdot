import { deviceMessage } from '@overdot/core';
import { deviceCall } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { readJson, json, apiError } from '@/server/http';
export async function POST(request: Request) {
  try {
    const form = deviceMessage.safeParse(await readJson(request));
    if (!form.success) return apiError('invalid');
    const token = request.headers.get('authorization')?.match(/^Bearer ([0-9a-f]{64})$/)?.[1];
    const response = await deviceCall(getDatabase(), token ?? '', form.data);
    return response ? json(response) : apiError('forbidden');
  } catch {
    return apiError('unexpected');
  }
}
