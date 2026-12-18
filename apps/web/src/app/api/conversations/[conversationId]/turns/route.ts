import { createTurnSchema, idSchema } from '@overdot/core';
import { artifactStorageEnabled, webSearchEnabled } from '@overdot/core/config';
import { getPreferences } from '@/i18n/request';
import { modelPermission } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

type Context = { params: Promise<{ conversationId: string }> };

export function POST(request: Request, { params }: Context) {
  return withMutation(request, createTurnSchema, async (workspace, ownerId, data, scope) => {
    const { conversationId } = await params;
    if (!idSchema.safeParse(conversationId).success) return apiError('notFound');
    if ((data.searchWeb && !webSearchEnabled()) || ((data.attachmentIds?.length || data.documentFormat) && !artifactStorageEnabled())) return apiError('forbidden');
    const { locale } = await getPreferences();
    const result = await workspace.enqueue(conversationId, { ...data, locale, initiatorId:scope.organizationId ? scope.actorId : undefined }, await modelPermission(ownerId));
    return 'turn' in result ? json(result.turn, 202) : apiError(result.error);
  },'work');
}
