import { createAgentSchema } from '@overdot/core';
import { agentAppearanceSchema } from '@overdot/core/appearance';
import { modelPermission } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

const create = createAgentSchema.extend({ appearance: agentAppearanceSchema.optional() });

export function POST(request: Request) {
  return withMutation(request, create, async (workspace, ownerId, data) => {
    if (!(await modelPermission(ownerId))(data)) return apiError('providerUnavailable');
    await workspace.ensure();
    return json(await workspace.createAgent(data), 201);
  });
}
