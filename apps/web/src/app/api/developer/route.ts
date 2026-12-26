import { keyChange } from '@overdot/core';
import { apps } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { withMutation, json, apiError } from '@/server/http';
export function POST(request: Request) {
  return withMutation(request, keyChange, async (_, owner, form, scope) => {
    const result = await apps(getDatabase(), owner, scope.actorId, form);
    return result ? json(result) : apiError('revisionConflict');
  });
}
