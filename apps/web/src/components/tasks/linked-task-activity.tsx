'use client';

import { taskSnapshotSchema, type TaskSnapshot, type TaskSummary } from '@overdot/core';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { LocalTimestamp } from '@/components/local-timestamp';
import { approvalHref } from '@/lib/activity-links';
import { TaskStatus } from './status';

export function useTask(id: string, open: boolean, revision?:string) {
  const [detail, setDetail] = useState<TaskSnapshot | null>();
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const { signal } = controller;
    void fetch(`/api/tasks/${id}`, { cache: 'no-store', signal }).then(async (response) => {
      if (!response.ok) throw new Error('Task unavailable.');
      const task = taskSnapshotSchema.parse(await response.json());
      if (!signal.aborted && task.id === id) setDetail(task);
    }).catch(() => { if (!signal.aborted) setDetail(null); });
    return () => controller.abort();
  }, [id, open, revision]);
  return detail;
}

function ChildResult({ child }: { child: TaskSummary }) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const task = useTask(child.id, open);
  const result = task?.state === 'completed' ? task.toolWork?.result : undefined;
  const reply = result ? (result.reference === null ? t('Tools.recorded', { code: result.code }) : t('Tools.referenceResult', { code: result.code, value: result.reference }))
    : task?.state === 'completed' && !task.codingMode && !task.toolWork
      ? task.attempts.findLast(({ state }) => state === 'completed')?.reply : undefined;
  return <>
    <TaskStatus state={task?.state ?? child.state} />
    <details onToggle={(event) => setOpen(event.currentTarget.open)} className="space-y-2">
      <summary className="cursor-pointer text-sm font-medium">{t('StudioChat.inspectChild')}</summary>
      {!task ? <p role="status" className="text-xs text-muted-foreground">{t(task === null ? 'StudioChat.runUnavailable' : 'StudioChat.loadingRun')}</p> : <dl className="space-y-2 text-sm">
        <div><dt className="font-semibold">{t('Tasks.objective')}</dt><dd dir="auto" className="whitespace-pre-wrap [overflow-wrap:anywhere]">{task.objective}</dd></div>
        <div><dt className="font-semibold">{t('Tasks.result')}</dt><dd dir="auto" className="whitespace-pre-wrap [overflow-wrap:anywhere]">{reply || t('StudioChat.childResultHint')}</dd></div>
      </dl>}
    </details>
  </>;
}

export function LinkedTaskActivity({ task, timeZone }: { task: TaskSummary; timeZone?: string }) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const detail = useTask(task.id, open);
  const state = detail?.state ?? task.state;
  return <article className="min-w-0 space-y-2 rounded-lg border bg-card p-3">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <Link href={`/workspace/tasks/${task.id}`} prefetch={false} dir="auto" className="min-w-0 font-semibold underline underline-offset-4 [overflow-wrap:anywhere]">{task.title}</Link>
      <TaskStatus state={state} />
    </div>
    <p className="text-xs text-muted-foreground"><LocalTimestamp value={task.createdAt} configuredTimeZone={timeZone} /></p>
    {state === 'awaiting_approval' && <Link href={approvalHref(task.id)} className="block text-sm font-medium text-brand-accent underline underline-offset-4">{t('Activity.review')}</Link>}
    <details onToggle={(event) => setOpen(event.currentTarget.open)} className="space-y-2">
      <summary className="cursor-pointer text-sm font-medium">{t('Collaboration.tree')}</summary>
      {!detail ? <p role="status" className="text-xs text-muted-foreground">{t(detail === null ? 'StudioChat.runUnavailable' : 'StudioChat.loadingRun')}</p> : detail.children.length ? <ul className="grid gap-3 border-l pl-3">
        {detail.children.map((child) => <li key={child.id} className="min-w-0 space-y-1">
          <Link href={`/workspace/tasks/${child.id}`} prefetch={false} dir="auto" className="block text-sm font-semibold underline [overflow-wrap:anywhere]">{child.agentName ?? child.title}</Link>
          <ChildResult child={child} />
        </li>)}
      </ul> : <p className="text-sm text-muted-foreground">{t('StudioChat.noChildren')}</p>}
    </details>
  </article>;
}
