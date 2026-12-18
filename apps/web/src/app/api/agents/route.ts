import { createAgentSchema } from '@overdot/core';
import { modelPermission } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

export function POST(request: Request) {
  return withMutation(request, createAgentSchema, async (workspace, ownerId, data) => {
    if (!(await modelPermission(ownerId))(data)) return apiError('providerUnavailable');
    await workspace.ensure();
    return json(await workspace.createAgent(data), 201);
  });
}
