import { idSchema } from '@overdot/core';
import { taskRepository } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, json, withWorkspace } from '@/server/http';

type Context = { params: Promise<{ taskId: string }> };

export function GET(request: Request, { params }: Context) {
  return withWorkspace(request, async (_, ownerId) => {
    const { taskId } = await params;
    if (!idSchema.safeParse(taskId).success) return apiError('notFound');
    const task = await taskRepository(getDatabase(), ownerId).find(taskId);
    return task ? json(task) : apiError('notFound');
  });
}
