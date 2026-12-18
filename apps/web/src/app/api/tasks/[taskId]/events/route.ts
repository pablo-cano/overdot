import { idSchema, isTaskActive } from '@overdot/core';
import { taskRepository } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, scopeStillAuthorized, withWorkspace } from '@/server/http';
import { streamSnapshots } from '@/server/stream';

type Context = { params: Promise<{ taskId: string }> };

export function GET(request: Request, { params }: Context) {
  return withWorkspace(request, async (_, ownerId, scope) => {
    const { taskId } = await params;
    if (!idSchema.safeParse(taskId).success) return apiError('notFound');
    const repository = taskRepository(getDatabase(), ownerId);
    const lookup = async () => await scopeStillAuthorized(scope) ? repository.find(taskId) : undefined;
    const task = await lookup();
    return task ? streamSnapshots(task, lookup, (snapshot) => isTaskActive(snapshot.state), request.signal, 200) : apiError('notFound');
  });
}
