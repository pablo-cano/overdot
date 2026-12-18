import { approvalDecisionSchema, idSchema } from '@overdot/core';
import { toolWorkRepository } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

type Context = { params: Promise<{ taskId: string }> };

export function POST(request: Request, { params }: Context) {
  return withMutation(request, approvalDecisionSchema, async (_, ownerId, input, scope) => {
    const { taskId } = await params;
    if (!idSchema.safeParse(taskId).success) return apiError('notFound');
    const status = await toolWorkRepository(getDatabase(), ownerId).decide(taskId, input.fingerprint, input.decision === 'approve', scope.actorId);
    return status === 'saved' ? json({ saved: true }) : apiError(status);
  });
}
