import { codingProfileSchema, codingUuid } from '@overdot/core/coding';
import { codingRepository } from '@overdot/db/workspace';
import { z } from 'zod';
import { getDatabase, modelPermission } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

export function POST(request: Request) {
  return withMutation(request, codingProfileSchema, async (_, ownerId, data) => {
    const result = await codingRepository(getDatabase(), ownerId).saveProfile(data, await modelPermission(ownerId));
    return result === 'saved' ? json({ saved: true }) : apiError(result);
  });
}

export function DELETE(request: Request) {
  return withMutation(request, z.strictObject({ agentId: codingUuid }), async (_, ownerId, { agentId }) => {
    return await codingRepository(getDatabase(), ownerId).removeProfile(agentId) ? json({ saved: true }) : apiError('notFound');
  });
}
