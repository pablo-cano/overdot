export const approvalHref = (taskId: string) => `/workspace/approvals#approval-${taskId}`;
export const publicationHref = (id: string) => `/workspace/approvals#publication-${id}`;

export function noticeHref({ id, kind, taskId }: { id: string; kind: string; taskId: string | null }) {
  if (kind === 'approval') {
    if (taskId) return approvalHref(taskId);
    if (id.startsWith('p:')) return publicationHref(id.slice(2));
    return '/workspace/approvals';
  }
  return taskId ? `/workspace/tasks/${taskId}` : '/workspace/tasks';
}
