import { createConversationSchema } from '@overdot/core';
import { artifactStorageEnabled, webSearchEnabled } from '@overdot/core/config';
import { getPreferences } from '@/i18n/request';
import { modelPermission } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

export function POST(request: Request) {
  return withMutation(request, createConversationSchema, async (workspace, ownerId, data, scope) => {
    if ((data.searchWeb && !webSearchEnabled()) || ((data.attachmentIds?.length || data.documentFormat) && !artifactStorageEnabled())) return apiError('forbidden');
    const { locale } = await getPreferences();
    const result = await workspace.createConversation(data.agentId, data.prompt, locale, await modelPermission(ownerId), data.project, data.searchWeb, { withoutMemory:data.withoutMemory, attachmentIds: data.attachmentIds, documentFormat: data.documentFormat, initiatorId:scope.organizationId ? scope.actorId : undefined }, {requestId:data.requestId});
    return 'error' in result ? apiError(result.error) : json(result, 201);
  },'work');
}
