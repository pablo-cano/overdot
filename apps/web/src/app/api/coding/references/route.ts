import { repoReferencesSchema } from '@overdot/core/trust';
import { codingRepository } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

export function POST(request: Request) {
  return withMutation(request, repoReferencesSchema, async (_, ownerId, input) => {
    return await codingRepository(getDatabase(), ownerId).saveReferences(input) ? json({ saved: true }) : apiError('notFound');
  });
}
