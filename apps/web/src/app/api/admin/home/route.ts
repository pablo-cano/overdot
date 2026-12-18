import { homeUpdateSchema } from '@overdot/core';
import { deploymentPolicy } from '@overdot/core/config';
import { publishHome } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

export function POST(request: Request) {
  return withMutation(request, homeUpdateSchema, async (_, id, data, scope) => {
    if (scope.organizationId || deploymentPolicy().commercial) return apiError('forbidden');
    const result = await publishHome(getDatabase(), id, data);
    return typeof result === 'string' ? apiError(result) : json(result);
  });
}
