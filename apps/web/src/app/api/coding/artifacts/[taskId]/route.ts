import { idSchema } from '@overdot/core';
import { taskRepository } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, withWorkspace } from '@/server/http';

type Context = { params: Promise<{ taskId: string }> };

export function GET(request: Request, { params }: Context) {
  return withWorkspace(request, async (_, ownerId) => {
    const { taskId } = await params;
    if (!idSchema.safeParse(taskId).success) return apiError('notFound');
    const snapshot = await taskRepository(getDatabase(), ownerId).find(taskId);
    const diff = snapshot?.codingRepository && snapshot.attempts.find(({ state, codingResult }) => state === 'completed' && codingResult)?.codingResult?.diff;
    if (!diff) return apiError('notFound');
    return new Response(diff, { headers: { 'content-type': 'text/plain; charset=utf-8', 'content-disposition': 'attachment; filename="candidate.diff"', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } });
  });
}
