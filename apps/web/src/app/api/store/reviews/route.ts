import { reviewAction } from '@overdot/core';
import { marketplace } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

export function POST(request: Request) {
  return withMutation(request, reviewAction, async (_repository, owner, action, scope) => {
    const result = await marketplace(getDatabase(), owner, scope.actorId).change(action);
    return typeof result === 'string' ? apiError(result) : json(result);
  });
}
