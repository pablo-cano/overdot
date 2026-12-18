import { idSchema, teamSchema } from '@overdot/core';
import { studioRepository } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

export async function PUT(request: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  if (!idSchema.safeParse(projectId).success) return apiError('notFound');
  return withMutation(request, teamSchema, async (_, ownerId, data, scope) => {
    const result = await studioRepository(getDatabase(), ownerId).saveTeam(scope.actorId, projectId, data);
    return typeof result === 'string' ? apiError(result) : json(result);
  });
}
