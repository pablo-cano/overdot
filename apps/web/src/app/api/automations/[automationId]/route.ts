import { idSchema } from '@overdot/core';
import { automationActionSchema } from '@overdot/core/automation';
import { allowedOpenAIModels, webResearchEnabled } from '@overdot/core/config';
import { automationRepository } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation, withWorkspace } from '@/server/http';

type Context = { params: Promise<{ automationId: string }> };

export function GET(request: Request, { params }: Context) {
  return withWorkspace(request, async (_, ownerId) => {
    const { automationId } = await params;
    if (!idSchema.safeParse(automationId).success) return apiError('notFound');
    const result = await automationRepository(getDatabase(), ownerId).find(automationId);
    return result ? json(result) : apiError('notFound');
  });
}

export function PATCH(request: Request, { params }: Context) {
  return withMutation(request, automationActionSchema, async (_, ownerId, data) => {
    const { automationId } = await params;
    if (!idSchema.safeParse(automationId).success) return apiError('notFound');
    const result = await automationRepository(getDatabase(), ownerId).change(automationId, data, allowedOpenAIModels, webResearchEnabled());
    return typeof result === 'string' ? apiError(result) : json(result);
  });
}
