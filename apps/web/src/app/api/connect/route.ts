import { deviceControl } from '@overdot/core';
import { connectView } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { withMutation, json, apiError } from '@/server/http';
export function POST(request: Request) {
  return withMutation(request, deviceControl, async (_, owner, form, scope) => {
    const result = await connectView(getDatabase(), owner, scope.actorId, form);
    return result ? json(result) : apiError('revisionConflict');
  });
}
