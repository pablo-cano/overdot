import { idSchema } from '@overdot/core';
import { z } from 'zod';
import { apiError, json, withMutation } from '@/server/http';

type Params = { params: Promise<{ conversationId: string; turnId: string }> };

export function POST(request: Request, { params }: Params) {
  return withMutation(request, z.strictObject({}), async (workspace) => {
    const { conversationId, turnId } = await params;
    if (!idSchema.safeParse(conversationId).success || !idSchema.safeParse(turnId).success) return apiError('notFound');
    const stopped = await workspace.stopTurn(conversationId, turnId);
    return stopped ? json(stopped) : apiError('notFound');
  });
}
