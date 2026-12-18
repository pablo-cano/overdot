import { codingUuid } from '@overdot/core/coding';
import { githubRequestSchema } from '@overdot/core/trust';
import { githubRepository } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation, withWorkspace } from '@/server/http';

export function GET(request: Request) {
  return withWorkspace(request, async (_, ownerId) => {
    const id = codingUuid.safeParse(new URL(request.url).searchParams.get('job'));
    if (!id.success) return apiError('notFound');
    const job = await githubRepository(getDatabase(), ownerId).job(id.data);
    return job ? json(job) : apiError('notFound');
  });
}

export function POST(request: Request) {
  return withMutation(request, githubRequestSchema, async (_, ownerId, input) => {
    const result = await githubRepository(getDatabase(), ownerId).request(input);
    return typeof result === 'string' ? apiError(result) : json(result, 'id' in result ? 202 : 200);
  });
}
