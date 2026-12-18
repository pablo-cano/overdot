import { createAgentSchema, idSchema } from '@overdot/core';
import { modelPermission } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

const editAgentSchema = createAgentSchema.extend({ name: createAgentSchema.shape.name.optional() });

type Context = { params: Promise<{ agentId: string }> };

export function PATCH(request: Request, { params }: Context) {
  return withMutation(request, editAgentSchema, async (workspace, ownerId, data) => {
    const { agentId } = await params;
    if (!idSchema.safeParse(agentId).success) return apiError('notFound');
    if (!(await modelPermission(ownerId))(data)) return apiError('providerUnavailable');
    const row = await workspace.updateAgent(agentId, data);
    return row ? json(row) : apiError('notFound');
  });
}
