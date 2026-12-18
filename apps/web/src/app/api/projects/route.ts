import { projectFieldsSchema } from '@overdot/core';
import { projectRepository } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { json, withMutation } from '@/server/http';

export function POST(request: Request) {
  return withMutation(request, projectFieldsSchema, async (workspace, ownerId, data) => {
    await workspace.ensure();
    return json(await projectRepository(getDatabase(), ownerId).create(data), 201);
  });
}
