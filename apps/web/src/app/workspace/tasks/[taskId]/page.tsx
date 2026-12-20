import { TaskTrail } from '@/components/tasks/trail';
import { idSchema,mayManage } from '@overdot/core';
import { artifactStorageEnabled } from '@overdot/core/config';
import { taskReportRepository, taskRepository } from '@overdot/db/workspace';
import { ArrowLeft, Network } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { WorkProjectLink } from '@/components/projects/work-project-link';
import { TaskDetail } from '@/components/tasks/task-detail';
import { Button } from '@/components/ui/button';
import { getPreferences } from '@/i18n/request';
import { getDatabase, requireWorkspace } from '@/server/context';

export default async function TaskPage({ params }: { params: Promise<{ taskId: string }> }) {
  const [{ ownerId,scope }, { taskId }, preferences, t] = await Promise.all([requireWorkspace(), params, getPreferences(), getTranslations()]);
  if (!idSchema.safeParse(taskId).success) notFound();
  const task = await taskRepository(getDatabase(), ownerId).find(taskId);
  if (!task) notFound();
  const reports = task.state === 'completed' && !task.codingRepository ? await taskReportRepository(getDatabase(), ownerId).list(taskId) : undefined;
  return (
    <div className="mx-auto max-w-230 px-5 py-7 sm:px-8 sm:py-12">
      <TaskTrail scope={scope.actorId + '.' + ownerId} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {task.project ? <WorkProjectLink project={task.project} /> : <Button asChild size="sm" variant="ghost"><Link href="/workspace/tasks"><ArrowLeft aria-hidden="true" />{t('Tasks.back')}</Link></Button>}
        <Button asChild size="sm" variant="outline"><Link prefetch={false} href={`/workspace/map?task=${task.id}`}><Network aria-hidden="true" />{t('Workspace.map')}</Link></Button>
      </div>
      <TaskDetail key={task.id} initial={task} reports={reports} manage={mayManage(scope)} documents={!!artifactStorageEnabled()} configuredTimeZone={preferences.timeZone} />
    </div>
  );
}
