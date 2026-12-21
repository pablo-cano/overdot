import { boardLanes, type BoardLane } from '@overdot/core';
import type { taskRepository } from '@overdot/db/workspace';
import { ArrowUpRight, CheckCircle2, CircleDashed, CirclePause, CircleX, LoaderCircle, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { approvalHref } from '@/lib/activity-links';
import { AgentAvatar } from '../agent-avatar';
import { LocalTimestamp } from '../local-timestamp';
import type { AgentLink } from '../workspace-nav';
import { TaskStatus } from './status';

export type BoardCards = Awaited<ReturnType<ReturnType<typeof taskRepository>['board']>>;
const lanes = {
  pending: [CircleDashed, 'bg-[#e6dfff]'],
  active: [LoaderCircle, 'bg-[#cfe5ff]'],
  waiting: [CirclePause, 'bg-[#ffe6ba]'],
  completed: [CheckCircle2, 'bg-[#c9eee4]'],
  failed: [TriangleAlert, 'bg-[#ffdcd1]'],
  cancelled: [CircleX, 'bg-neutral-200'],
} as const;

export async function Board({ cards, filters, agents, projects, timeZone }: {
  cards: BoardCards;
  filters: Record<string, string>;
  agents: Pick<AgentLink, 'id' | 'name' | 'appearance'>[];
  projects: { id: string; name: string }[];
  timeZone?: string;
}) {
  const t = await getTranslations();
  const names = new Map(projects.map(p => [p.id, p.name]));
  const people = new Map(agents.map(a => [a.id, a]));
  const visible = boardLanes.filter(key => (key !== 'failed' && key !== 'cancelled') || cards.some(task => task.lane === key));
  function column(key: BoardLane) {
    const items = cards.filter(task => task.lane === key);
    const total = items[0]?.total ?? 0;
    const secondary = key === 'failed' || key === 'cancelled';
    if (secondary && !total) return null;
    const [Icon, tint] = lanes[key];
    return (
      <section key={key} data-lane={key} id={'column-' + key} tabIndex={-1} aria-labelledby={'lane-' + key}
        className={'min-w-0 scroll-mt-24 rounded-2xl border bg-sidebar p-2.5 focus-visible:ring-2 focus-visible:ring-ring ' + (secondary ? 'sm:col-span-2' : '')}>
        <h3 id={'lane-' + key} className="flex items-center gap-2 px-1 pt-1 pb-3 text-sm font-semibold">
          <span className={'grid size-7 shrink-0 place-items-center rounded-full text-neutral-950 ' + tint}>
            <Icon className="size-4" aria-hidden="true" />
          </span>
          {t(`Board.${key}`)}
          <span className="ms-auto rounded-full border bg-card px-2 py-0.5 text-xs tabular-nums">{total}</span>
        </h3>
        {!total ? <p className="px-2 py-4 text-center text-xs text-muted-foreground">{t('Board.empty')}</p> : (
          <ul className={'grid content-start gap-2.5 ' + (secondary ? 'sm:grid-cols-2' : '')}>
            {items.map(task => {
              const agent = people.get(task.agentId);
              const project = task.projectId && names.get(task.projectId);
              const retry = task.state === 'retry_wait';
              const stamp = retry ? task.availableAt : task.state === 'scheduled' ? task.scheduledFor : undefined;
              return (
                <li key={task.id} className="min-w-0 rounded-xl border bg-card text-sm shadow-xs [overflow-wrap:anywhere] hover:border-input">
                  <Link prefetch={false} href={'/workspace/tasks/' + task.id} className="group grid gap-2.5 rounded-xl p-3 focus-visible:ring-2 focus-visible:ring-ring">
                    <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                      <AgentAvatar className="size-7 shrink-0 bg-transparent" agentId={task.agentId} appearance={agent?.appearance} />
                      <span className="truncate" dir="auto">{task.agentName ?? agent?.name ?? t('Agents.defaultName')}</span>
                      <ArrowUpRight aria-hidden="true" className="ms-auto size-4 shrink-0" />
                    </div>
                    <p className="line-clamp-3 font-semibold group-hover:underline" dir="auto">{task.title}</p>
                    {project && <span className="truncate text-xs text-muted-foreground" dir="auto">{project}</span>}
                    {(key === 'pending' || key === 'waiting') && <TaskStatus state={task.state} />}
                    {!!task.children && <span className="text-xs">{t('Board.children', { count: task.done, total: task.children })}</span>}
                    {stamp && <span className="text-xs text-muted-foreground">{t(retry ? 'Tasks.retryAt' : 'Schedule.due')} · <LocalTimestamp value={stamp} configuredTimeZone={timeZone} /></span>}
                  </Link>
                  {task.state === 'awaiting_approval' && <Link className="block border-t p-3 text-xs font-medium underline" href={approvalHref(task.id)}>{t('Activity.review')}</Link>}
                </li>
              );
            })}
          </ul>
        )}
        {total > items.length && <Link aria-label={t('Board.more') + ' · ' + t('Board.allIn', { lane: t(`Board.${key}`) })} className="block px-1 pt-3 pb-1 text-center text-sm underline"
          href={'/workspace/tasks?' + new URLSearchParams({ ...filters, state: key })}>{t('Board.more')}</Link>}
      </section>
    );
  }
  return <>
    <nav data-columns="" aria-label={t('Board.jump')}
      className="flex flex-wrap gap-1.5 xl:sr-only xl:focus-within:not-sr-only">
      {visible.map(key => <a key={key} href={'#column-' + key}
        className="inline-flex min-h-9 items-center gap-2 rounded-full border bg-card px-3 text-xs font-medium hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">
        <span aria-hidden="true" className={'size-2.5 shrink-0 rounded-full ' + lanes[key][1]} />
        {t(`Board.${key}`)}
      </a>)}
    </nav>
    <div className="grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-4">{visible.map(column)}</div>
  </>;
}
