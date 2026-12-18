import { codingTaskInput } from '@overdot/core/coding';
import { codingRepository } from '@overdot/db/workspace';
import { getPreferences } from '@/i18n/request';
import { getDatabase, modelPermission } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

export function POST(request: Request) {
  return withMutation(request, codingTaskInput, async (_, ownerId, input) => {
    const { locale } = await getPreferences();
    const result = await codingRepository(getDatabase(), ownerId).create(input, locale, await modelPermission(ownerId));
    return typeof result === 'string' ? apiError(result) : json(result, 202);
  });
}
