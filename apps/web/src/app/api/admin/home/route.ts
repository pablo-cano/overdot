import { homeUpdateSchema } from '@overdot/core';
import { deploymentPolicy } from '@overdot/core/config';
import { modelControl, publishHome, readHome } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation, withWorkspace } from '@/server/http';

export function POST(request: Request) {
  return withMutation(request, homeUpdateSchema, async (_, id, data, scope) => {
    if (scope.organizationId || deploymentPolicy().commercial) return apiError('forbidden');
    const result = await publishHome(getDatabase(), id, data);
    return typeof result === 'string' ? apiError(result) : json(result);
  });
}

export function GET(request: Request) {
  return withWorkspace(request, async (_, id, scope) => {
    const db = getDatabase();
    if (scope.organizationId || deploymentPolicy().commercial || !await modelControl(db).isOperator(id)) return apiError('forbidden');
    return json(await readHome(db));
  });
}
