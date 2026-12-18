import { effectAction } from '@overdot/core';
import { reviewEffect } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, withMutation, json } from '@/server/http';

export function POST(request: Request) {
  return withMutation(request, effectAction, async (_, owner, form, scope) => {
    if (process.env.OVERDOT_MCP_WRITES !== '1') return apiError('forbidden');
    const result = await reviewEffect(getDatabase(), owner, scope.actorId, form);
    return result === false ? apiError('revisionConflict') : json(result);
  });
}
