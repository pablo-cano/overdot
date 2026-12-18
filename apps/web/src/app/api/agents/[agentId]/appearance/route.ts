import { idSchema } from '@overdot/core';
import { agentAppearanceSchema } from '@overdot/core/appearance';
import { z } from 'zod';
import { apiError, json, withMutation } from '@/server/http';

const requestSchema = z.strictObject({ appearance: agentAppearanceSchema.nullable() });

export function PATCH(request: Request, { params }: { params: Promise<{ agentId: string }> }) {
  return withMutation(request, requestSchema, async (workspace, _ownerId, { appearance }) => {
    const { agentId } = await params;
    if (!idSchema.safeParse(agentId).success) return apiError('notFound');
    const saved = await workspace.updateAgentAppearance(agentId, appearance);
    return saved ? json(saved) : apiError('notFound');
  });
}
