import { idSchema, saveSkillAssignmentsSchema } from '@overdot/core';
import { skillRepository } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

export function PUT(request: Request, { params }: { params: Promise<{ agentId: string }> }) {
  return withMutation(request, saveSkillAssignmentsSchema, async (_, ownerId, values, scope) => {
    const id = idSchema.safeParse((await params).agentId);
    if (!id.success) return apiError('notFound');
    const result = await skillRepository(getDatabase(), ownerId).assign(scope.actorId, id.data, values);
    return typeof result === 'string' ? apiError(result) : json(result);
  });
}
