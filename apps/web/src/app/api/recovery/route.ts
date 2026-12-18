import { recoverySchema } from '@overdot/core';
import { webConfig } from '@overdot/core/config';
import { redeemRecoveryCode } from '@overdot/db/workspace';
import { getAuth, getDatabase } from '@/server/context';
import { apiError, json, readJson } from '@/server/http';

export async function POST(request: Request) {
  if (request.headers.get('origin') !== webConfig().origin) return apiError('forbidden');
  const input = recoverySchema.safeParse(await readJson(request));
  if (!input.success) return apiError('invalid');
  try {
    const { email, code, password } = input.data;
    const auth = await getAuth().$context;
    const reset = await redeemRecoveryCode(getDatabase(), email, code, () => auth.password.hash(password));
    return reset ? json({ saved: true }) : apiError('invalid');
  } catch {
    return apiError('unexpected');
  }
}
