import { passwordSchema } from '@overdot/core';
import { issueRecoveryCode } from '@overdot/db/workspace';
import { z } from 'zod';
import { getAuth, getDatabase } from '@/server/context';
import { apiError, json, withAccountMutation } from '@/server/http';

export function POST(request: Request) {
  return withAccountMutation(request, z.strictObject({ password: passwordSchema }), async (userId, data) => {
    const { password } = await getAuth().$context;
    const result = await issueRecoveryCode(getDatabase(), {
      userId, verify: (hash) => password.verify({ hash, password: data.password }),
    });
    if (result.error === 'limited') return json({ error: 'limited' }, 429);
    return result.code ? json(result) : apiError('invalid');
  });
}
