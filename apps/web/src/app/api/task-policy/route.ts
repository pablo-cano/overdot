import { taskPolicy } from '@overdot/core';
import { policies } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, withMutation, json } from '@/server/http';
export function POST(request: Request) {
  return withMutation(request, taskPolicy, async (_, owner, form, scope) => {
    const rows = await policies(getDatabase(), owner, scope.actorId, form);
    return rows ? json(rows) : apiError('revisionConflict');
  });
}
