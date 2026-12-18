import { deleteKnowledgeSchema, idSchema, updateKnowledgeSchema } from '@overdot/core';
import { knowledgeRepository } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation, withWorkspace } from '@/server/http';

type Context = { params: Promise<{ projectId: string; entryId: string }> };

function entryScope(ownerId: string, projectId: string, entryId: string) {
  if (!idSchema.safeParse(projectId).success || !idSchema.safeParse(entryId).success) return undefined;
  return knowledgeRepository(getDatabase(), ownerId, projectId);
}

export function GET(request: Request, { params }: Context) {
  return withWorkspace(request, async (_, ownerId) => {
    const { projectId, entryId } = await params;
    const entry = await entryScope(ownerId, projectId, entryId)?.find(entryId);
    if (!entry) return apiError('notFound');
    const response = json({ ...entry, projectId });
    if (new URL(request.url).searchParams.get('download') === '1') {
      response.headers.set('Content-Disposition', `attachment; filename="overdot-knowledge-${entry.id}.json"`);
    }
    return response;
  });
}

export function PATCH(request: Request, { params }: Context) {
  return withMutation(request, updateKnowledgeSchema, async (_, ownerId, data) => {
    const { projectId, entryId } = await params;
    const repository = entryScope(ownerId, projectId, entryId);
    if (!repository) return apiError('notFound');
    const result = await repository.update(entryId, data);
    return 'error' in result ? apiError(result.error) : json(result);
  });
}

export function DELETE(request: Request, { params }: Context) {
  return withMutation(request, deleteKnowledgeSchema, async (_, ownerId, data) => {
    const { projectId, entryId } = await params;
    const repository = entryScope(ownerId, projectId, entryId);
    if (!repository) return apiError('notFound');
    const result = await repository.remove(entryId, data.version);
    return 'error' in result ? apiError(result.error) : json(result);
  });
}
