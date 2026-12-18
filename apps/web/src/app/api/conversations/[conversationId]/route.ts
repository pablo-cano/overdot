import { idSchema } from '@overdot/core';
import { apiError, json, withWorkspace } from '@/server/http';

type Context = { params: Promise<{ conversationId: string }> };

export function GET(request: Request, { params }: Context) {
  return withWorkspace(request, async (workspace) => {
    const { conversationId } = await params;
    if (!idSchema.safeParse(conversationId).success) return apiError('notFound');
    const thread = await workspace.findConversation(conversationId);
    if (!thread) return apiError('notFound');
    return json({ ...thread, ...await workspace.history(thread.id) });
  });
}
