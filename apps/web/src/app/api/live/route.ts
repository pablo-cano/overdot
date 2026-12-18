import { liveAction } from '@overdot/core';
import { liveBrowser } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, withMutation, json } from '@/server/http';

export function POST(request: Request) {
  return withMutation(request, liveAction, async (_, owner, form, scope, login) => {
    const result = await liveBrowser(getDatabase(), owner, scope.actorId, login, form);
    return typeof result === 'string' ? apiError(result) : json(result);
  });
}
