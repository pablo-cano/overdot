import { idSchema, knowledgeFieldsSchema } from '@overdot/core';
import { knowledgeRepository } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

type Context = { params: Promise<{ projectId: string }> };

export function POST(request: Request, { params }: Context) {
  return withMutation(request, knowledgeFieldsSchema, async (_, ownerId, data) => {
    const { projectId } = await params;
    if (!idSchema.safeParse(projectId).success) return apiError('notFound');
    const entry = await knowledgeRepository(getDatabase(), ownerId, projectId).create(data);
    return entry ? json(entry, 201) : apiError('notFound');
  });
}
