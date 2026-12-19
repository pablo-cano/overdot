import { deploymentPolicy } from '@overdot/core/config';
import { modelControl } from '@overdot/db/workspace';
import { z } from 'zod';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

export function POST(request: Request) {
  return withMutation(request, z.strictObject({ enable: z.literal(true) }), async (_, owner, _data, scope) => {
    if (deploymentPolicy().commercial || scope.organizationId || owner !== scope.actorId) return apiError('forbidden');
    const result = await modelControl(getDatabase()).activateFreeAgent(owner);
    return typeof result === 'string' ? apiError(result) : json(result);
  });
}
