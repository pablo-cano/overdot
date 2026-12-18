import { storeAction } from '@overdot/core';
import { studioRepository } from '@overdot/db/workspace';
import { getPreferences } from '@/i18n/request';
import { getDatabase, modelPermission } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

export function POST(request: Request) {
  return withMutation(request, storeAction, async (repo, ownerId, data, scope) => {
    const { locale } = await getPreferences();
    const preference = await repo.modelPreference();
    const result = await studioRepository(getDatabase(), ownerId).change(
      scope.actorId,
      data,
      locale,
      (await modelPermission(ownerId))(preference) ? preference : undefined,
    );
    return typeof result === 'string' ? apiError(result) : json(result);
  });
}
