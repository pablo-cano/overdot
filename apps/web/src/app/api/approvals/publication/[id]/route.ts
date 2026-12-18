import { codingUuid } from '@overdot/core/coding';
import { publicationDecision } from '@overdot/core/trust';
import { publicationRepository } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

export function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return withMutation(request, publicationDecision, async (_, ownerId, { fingerprint, approve }) => {
    const id = codingUuid.safeParse((await context.params).id);
    if (!id.success) return apiError('notFound');
    const result = await publicationRepository(getDatabase(), ownerId).decide(id.data, fingerprint, approve);
    return result === 'saved' ? json({ saved: true }) : apiError(result);
  });
}
