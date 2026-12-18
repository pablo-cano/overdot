import { idSchema, createTaskSchema } from '@overdot/core';
import { artifactStorageEnabled, deploymentPolicy,navigationAllowed, webResearchEnabled, webSearchEnabled } from '@overdot/core/config';
import { taskRepository } from '@overdot/db/workspace';
import { getPreferences } from '@/i18n/request';
import { modelPermission, getDatabase } from '@/server/context';
import { apiError, json, withMutation, withWorkspace } from '@/server/http';

export function GET(request: Request) {
  return withWorkspace(request, async (_, ownerId) => {
    const before = new URL(request.url).searchParams.get('before');
    if (before !== null && !idSchema.safeParse(before).success) return apiError('invalid');
    return json(await taskRepository(getDatabase(), ownerId).list(before ?? undefined));
  });
}

export function POST(request: Request) {
  return withMutation(request, createTaskSchema, async (_, ownerId, data, scope) => {
    if(data.connectorPin&&scope.actorId!==ownerId)return apiError('forbidden');
    if(data.navigation&&!navigationAllowed(data.researchUrls?.[0]))return apiError('forbidden');
    if (data.coding && !deploymentPolicy().localCoding) return apiError('forbidden');
    if ((data.researchUrls && !webResearchEnabled()) || (data.searchWeb && !webSearchEnabled()) || ((data.documentFormat || data.attachmentIds?.length) && !artifactStorageEnabled())) return apiError('forbidden');
    const { locale } = await getPreferences();
    const result = await taskRepository(getDatabase(), ownerId).create({ ...data, locale, initiatorId:scope.organizationId ? scope.actorId : undefined }, await modelPermission(ownerId));
    return 'error' in result ? apiError(result.error) : json(result, 202);
  },'work');
}
