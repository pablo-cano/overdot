import { idSchema, reviseSkillSchema } from '@overdot/core';
import { skillRepository } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

export function PATCH(request: Request, { params }: { params: Promise<{ skillId: string }> }) {
  return withMutation(request, reviseSkillSchema, async (_, ownerId, values, scope) => {
    const id = idSchema.safeParse((await params).skillId);
    if (!id.success) return apiError('notFound');
    const result = await skillRepository(getDatabase(), ownerId).revise(scope.actorId, id.data, values);
    return typeof result === 'string' ? apiError(result) : json(result);
  });
}
