import { integrationActionSchema } from '@overdot/core';
import { integrationRepository } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation, withWorkspace } from '@/server/http';

export function GET(request: Request) {
  return withWorkspace(request, async (_, ownerId) => json(await integrationRepository(getDatabase(), ownerId).inventory()));
}

export function POST(request: Request) {
  return withMutation(request, integrationActionSchema, async (workspace, ownerId, input, scope) => {
    await workspace.ensure();
    const status = await integrationRepository(getDatabase(), ownerId).change(input, scope.actorId);
    return status === 'saved' ? json({ saved: true }) : apiError(status);
  });
}
