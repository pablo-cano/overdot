import { repositoryKnowledgeSchema } from '@overdot/core/coding';
import { codingRepository } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

export function POST(request: Request) {
  return withMutation(request, repositoryKnowledgeSchema, async (_, ownerId, data) => {
    return await codingRepository(getDatabase(), ownerId).saveKnowledge(data) ? json({ saved: true }) : apiError('notFound');
  });
}
