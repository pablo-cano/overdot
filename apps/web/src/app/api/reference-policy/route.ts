import { contextPolicy } from '@overdot/core';
import { setPolicy } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { withMutation, json, apiError } from '@/server/http';

export function POST(request: Request) {
  return withMutation(request, contextPolicy, async (_, owner, form, scope) => {
    if (owner !== scope.actorId) return apiError('forbidden');
    return (await setPolicy(getDatabase(), owner, form))
      ? json({ id: form.project })
      : apiError('revisionConflict');
  });
}
