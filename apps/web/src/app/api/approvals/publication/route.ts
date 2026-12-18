import { proposalInput } from '@overdot/core/trust';
import { publicationRepository } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

export function POST(request: Request) {
  return withMutation(request, proposalInput, async (_, ownerId, input) => {
    const result = await publicationRepository(getDatabase(), ownerId).submit(input);
    return typeof result === 'string' ? apiError(result) : json(result, 201);
  });
}
