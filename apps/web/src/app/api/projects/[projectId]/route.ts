import { idSchema, projectFieldsSchema } from '@overdot/core';
import { projectRepository } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

type Context = { params: Promise<{ projectId: string }> };

export function PATCH(request: Request, { params }: Context) {
  return withMutation(request, projectFieldsSchema, async (_, ownerId, data) => {
    const { projectId } = await params;
    if (!idSchema.safeParse(projectId).success) return apiError('notFound');
    const project = await projectRepository(getDatabase(), ownerId).update(projectId, data);
    return project ? json(project) : apiError('notFound');
  });
}
