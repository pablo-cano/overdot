import { collaborationSchema, idSchema } from '@overdot/core';
import { collaborationRepository } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

type Context = { params: Promise<{ agentId: string }> };

export function PATCH(request: Request, { params }: Context) {
  return withMutation(request, collaborationSchema, async (_, ownerId, data) => {
    const { agentId } = await params;
    if (!idSchema.safeParse(agentId).success) return apiError('notFound');
    const result = await collaborationRepository(getDatabase(), ownerId).save(agentId, data);
    return result === 'saved' ? json(data) : apiError(result);
  });
}
