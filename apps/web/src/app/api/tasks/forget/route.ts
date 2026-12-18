import { z } from 'zod';
import { forgetProfiles } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { json, withMutation } from '@/server/http';
export function POST(request: Request) {
  return withMutation(
    request,
    z.strictObject({}),
    async (_, owner, _form, scope) => {
      await forgetProfiles(getDatabase(), owner, scope.actorId);
      return json({ forgotten: true });
    },
    'work',
  );
}
