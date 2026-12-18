import { idSchema } from '@overdot/core';
import { taskRepository } from '@overdot/db/workspace';
import { z } from 'zod';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

type Context = { params: Promise<{ taskId: string }> };
const cancelRequest = z.strictObject({});

export function POST(request: Request, { params }: Context) {
  return withMutation(request, cancelRequest, async (_, ownerId) => {
    const { taskId } = await params;
    if (!idSchema.safeParse(taskId).success) return apiError('notFound');
    const repository = taskRepository(getDatabase(), ownerId);
    if (!await repository.cancel(taskId)) return apiError('notFound');
    const task = await repository.find(taskId);
    return task ? json(task) : apiError('notFound');
  });
}
