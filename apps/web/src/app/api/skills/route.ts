import { skillDefinitionSchema } from '@overdot/core';
import { skillRepository } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

export function POST(request: Request) {
  return withMutation(request, skillDefinitionSchema, async (workspace, ownerId, values, scope) => {
    await workspace.ensure();
    const result = await skillRepository(getDatabase(), ownerId).create(scope.actorId, values);
    return typeof result === 'string' ? apiError(result) : json(result, 201);
  });
}
