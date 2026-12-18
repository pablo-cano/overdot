import { idSchema } from '@overdot/core';
import { apiError, scopeStillAuthorized, withWorkspace } from '@/server/http';
import { streamTurn } from '@/server/stream';

type Context = { params: Promise<{ conversationId: string; turnId: string }> };

export function GET(request: Request, { params }: Context) {
  return withWorkspace(request, async (workspace, _, scope) => {
    const { conversationId, turnId } = await params;
    if (!idSchema.safeParse(conversationId).success || !idSchema.safeParse(turnId).success) return apiError('notFound');
    const lookup = async () => await scopeStillAuthorized(scope) ? workspace.findTurn(conversationId, turnId) : undefined;
    const turn = await lookup();
    return turn ? streamTurn(turn, lookup, request.signal) : apiError('notFound');
  });
}
