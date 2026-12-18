import { idSchema, lessonAction } from '@overdot/core';
import { reviewLesson } from '@overdot/db/workspace';
import { modelPermission, getDatabase } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

export function POST(request: Request, { params }: { params: Promise<{ taskId: string }> }) {
  return withMutation(request, lessonAction, async (_, owner, form, scope) => {
    const { taskId } = await params;
    if (!idSchema.safeParse(taskId).success) return apiError('notFound');
    const result = await reviewLesson(
      getDatabase(),
      owner,
      scope.actorId,
      taskId,
      form,
      form.action === 'rehearse' ? await modelPermission(owner) : undefined,
    );
    return typeof result === 'string' ? apiError(result) : json(result);
  });
}
