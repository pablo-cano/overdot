import { practiceAction } from '@overdot/core';
import { practice } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, withMutation, json } from '@/server/http';

export function POST(request: Request) {
  return withMutation(request, practiceAction, async (workspace, owner, form, scope) => {
    await workspace.ensure();
    const error = await practice(getDatabase(), owner, scope.actorId, form);
    return error ? apiError(error) : json({ ok: true });
  });
}
