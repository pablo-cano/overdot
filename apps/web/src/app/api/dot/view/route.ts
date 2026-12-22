import { accountView } from '@overdot/db/workspace';
import { z } from 'zod';
import { getDatabase } from '@/server/context';
import { json, withAccountMutation } from '@/server/http';

export function POST(request: Request) {
  return withAccountMutation(request, z.strictObject({ simple: z.boolean() }), async (actor, { simple }) =>
    json({ simple: await accountView(getDatabase(), actor, simple) }),
  );
}
