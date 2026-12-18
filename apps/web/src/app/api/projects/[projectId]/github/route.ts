import { idSchema, projectAccessSchema } from '@overdot/core';
import { deploymentPolicy } from '@overdot/core/config';
import { projectAccess } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

export async function PUT(request: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  if (!deploymentPolicy().localCoding || !idSchema.safeParse(projectId).success) return apiError('notFound');
  return withMutation(request, projectAccessSchema, async (_, ownerId, input, scope) => {
    const result = await projectAccess(getDatabase(), ownerId).change(scope.actorId, projectId, input);
    return typeof result === 'string' ? apiError(result) : json(result);
  });
}
