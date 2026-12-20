import { idSchema, type TaskFailure, type TaskSummary } from '@overdot/core';
import { OfficeView, type OfficeData } from './office-loader';
import { Building2, ArrowUpRight, Columns3, List, Search } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { approvalHref } from '@/lib/activity-links';
import { LocalTimestamp } from '../local-timestamp';
import { AgentAvatar } from '../agent-avatar';
import type { AgentLink } from '../workspace-nav';
import { Button } from '../ui/button';
import { Input } from '../ui/fields';
import { Choice } from '../ui/choice';
import { TaskStatus, taskFailureKeys } from './status';

import { Board, type BoardCards } from './board';

export type RunQuery = Record<string, string | string[] | undefined>;
const states = ['all', 'pending', 'active', 'waiting', 'scheduled', 'awaiting_approval', 'completed', 'failed', 'cancelled'] as const;

export function runFilters(query: RunQuery) {
  const { before, agent, project, q, state } = query;
  if (
    [before, agent, project].some((key) => key && key !== 'all' && !idSchema.safeParse(key).success) ||
    before === 'all' ||
    (q != null && (typeof q !== 'string' || q.length > 160 || q.includes('\0')))
  )
    notFound();
  const filters: Record<string, string> = {};
  if (typeof q === 'string' && q.trim()) filters.q = q.trim();
  if (typeof agent === 'string' && agent !== 'all' && agent) filters.agent = agent;
  if (typeof project === 'string' && project !== 'all' && project) filters.project = project;
  if (typeof state === 'string' && state !== 'all' && states.some((s) => s === state)) filters.state = state;
  return filters;
}

export async function RunList({
  history,
  cards,
  office, officeKey, manage,
  projects = [],
  agents,
  timeZone,
  filters,
  before,
  activity = false,
}: {
  projects?: { id: string; name: string }[];
  cards?: BoardCards;
  office?: OfficeData;
  officeKey?: string;
  manage?: boolean;
  history: { tasks: (TaskSummary & { agentId: string; failure: TaskFailure | null })[]; olderThan?: string };
  agents: (Pick<AgentLink, 'id' | 'name' | 'appearance'> & {description?:string})[];
  timeZone?: string;
  filters: Record<string, string>;
  before?: string;
  activity?: boolean;
}) {
  const t = await getTranslations();
  const path = activity ? '/workspace/activity' : '/workspace/tasks';
  const query = new URLSearchParams(filters);
  const viewQuery = new URLSearchParams(filters);
  viewQuery.delete('state');
  const listUrl = path + (viewQuery.size ? '?' + viewQuery : '');
  viewQuery.set('view', 'board');
  const boardUrl = path + '?' + viewQuery;
  viewQuery.set('view','office');
  const officeUrl=path+'?'+viewQuery;
  const title = activity ? 'activity-runs' : 'task-history';
  const clear = Object.keys(filters).length > 0;
  const url = (state: string) => {
    const params = new URLSearchParams(filters);
    if (state === 'all') params.delete('state');
    else params.set('state', state);
    return params.size ? path + '?' + params : path;
  };
  return (
    <section aria-labelledby={title} className="grid min-w-0 content-start gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={title} className="text-lg font-semibold">
          {t(activity ? 'Activity.runs' : office ? 'Office.title' : cards ? 'Board.title' : 'Tasks.history')}
        </h2>
        {!activity && (
          <nav aria-label={t('Board.view')} className="flex max-w-full flex-wrap gap-1 rounded-3xl border bg-sidebar p-1 text-sm">
            {([['list', List, listUrl], ['board', Columns3, boardUrl], ['office', Building2, officeUrl]] as const).map(([key, Icon, href]) => (
              <Link key={key} href={href} aria-current={key === (office ? 'office' : cards ? 'board' : 'list') ? 'page' : undefined}
                className="flex items-center gap-1.5 rounded-full px-3 py-1.5 font-medium hover:underline aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground">
                <Icon aria-hidden="true" className="size-4" />{key === 'office' ? t('Office.title') : t(`Board.${key}`)}
              </Link>
            ))}
          </nav>
        )}
        {activity && (
          <Link href="/workspace/tasks" className="text-sm font-medium hover:underline">
            {t('Activity.allRuns')} ↗
          </Link>
        )}
      </div>
      <form method="get" action={path} className="flex flex-wrap gap-2" key={query.toString()}>
        <div className="relative min-w-40 flex-1 max-sm:basis-full">
          <Search className="absolute start-3 top-2.5 size-4 text-muted-foreground" aria-hidden="true" />
          <Input
            aria-label={t('Hub.searchHistory')}
            placeholder={t('Hub.searchRuns')}
            className="ps-9"
            type="search"
            maxLength={160}
            name="q"
            defaultValue={filters.q}
          />
        </div>
        <div className="w-full min-w-36 max-w-full sm:w-50">
          <label className="sr-only" htmlFor="by-agent">
            {t('Hub.filterAgent')}
          </label>
          <Choice
            id="by-agent"
            name="agent"
            defaultValue={filters.agent ?? 'all'}
            items={[
              { value: 'all', label: t('Hub.allAgents') },
              ...agents.map((a) => ({ value: a.id, label: a.name ?? t('Agents.defaultName') })),
            ]}
          />
        </div>
        {office && <input type="hidden" name="view" value="office" />}
        {cards && <input type="hidden" name="view" value="board" />}
        {!activity && projects.length ? (
          <div className="w-full min-w-36 max-w-full sm:w-50">
            <label className="sr-only" htmlFor="by-project">{t('Board.projects')}</label>
            <Choice id="by-project" name="project" defaultValue={filters.project ?? 'all'}
              items={[{ value: 'all', label: t('Board.projects') }, ...projects.map(p => ({ value: p.id, label: p.name }))]} />
          </div>
        ) : filters.project && <input type="hidden" name="project" value={filters.project} />}
        {filters.state && <input type="hidden" name="state" value={filters.state} />}
        <Button type="submit" variant="outline">
          {t('Knowledge.searchButton')}
        </Button>
        {clear && (
          <Button asChild variant="ghost">
            <Link href={office ? path+'?view=office' : cards ? path + '?view=board' : path}>{t('Hub.clear')}</Link>
          </Button>
        )}
      </form>
      {office ? <OfficeView data={office} agents={agents.map(({id,name,appearance,description})=>({id,name,appearance,description}))} manage={!!manage}
        projects={projects} scope={officeKey!} filters={filters} /> : cards ? <Board cards={cards} agents={agents} projects={projects} filters={filters} timeZone={timeZone} /> : <>
      <div className="flex flex-wrap gap-1">
        {states.map((s) => (
          <Link
            className="rounded-full px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-accent aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
            aria-current={(filters.state ?? 'all') === s ? 'page' : undefined}
            href={url(s)}
            key={s}
          >
            {s === 'waiting' || s === 'pending' ? t(`Board.${s}`) : t(`Hub.${s === 'awaiting_approval' ? 'awaitingApproval' : s}`)}
          </Link>
        ))}
      </div>
      {history.tasks.length ? (
        <ul className="min-w-0 divide-y overflow-hidden rounded-2xl border">
          {history.tasks.map((task) => {
            const agent = agents.find((a) => a.id === task.agentId);
            return (
              <li key={task.id} className="min-w-0">
                <Link
                  prefetch={false}
                  href={`/workspace/tasks/${task.id}`}
                  className="group grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 px-4 py-3 hover:bg-sidebar sm:grid-cols-[auto_minmax(0,1fr)_auto_auto]"
                >
                  <AgentAvatar agentId={task.agentId} appearance={agent?.appearance} className="size-9 bg-transparent" />
                  <div className="grid min-w-0 gap-1">
                    <span
                      className="line-clamp-2 text-sm font-medium [overflow-wrap:anywhere] group-hover:underline"
                      dir="auto"
                    >
                      {task.title}
                    </span>
                    <span className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                      <span>{task.agentName ?? agent?.name ?? t('Agents.defaultName')}</span> ·{' '}
                      <LocalTimestamp value={task.createdAt} configuredTimeZone={timeZone} />
                    </span>
                    {task.state === 'scheduled' && task.scheduledFor && (
                      <span className="text-xs">
                        {t('Schedule.due')} · <LocalTimestamp value={task.scheduledFor} configuredTimeZone={timeZone} />
                      </span>
                    )}
                    {task.state === 'failed' && task.failure && (
                      <span className="text-xs text-danger">{t(`Tasks.failure.${taskFailureKeys[task.failure]}`)}</span>
                    )}
                  </div>
                  <div className="col-start-2 sm:col-auto">
                    <TaskStatus state={task.state} />
                  </div>
                  <ArrowUpRight aria-hidden="true" className="hidden size-4 text-muted-foreground sm:block" />
                </Link>
                {task.state === 'awaiting_approval' && (
                  <Link href={approvalHref(task.id)} className="ms-16 mb-3 inline-block text-sm font-medium underline">
                    {t('Activity.review')}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-xl border p-6 text-sm text-muted-foreground">{t(clear ? 'Hub.noRuns' : 'Tasks.empty')}</p>
      )}
      <div className="flex justify-between gap-2 text-sm">
        {before && <Link href={path + '?' + query}>{t('Tasks.latest')}</Link>}
        {history.olderThan && (
          <Link href={path + '?' + new URLSearchParams({ ...filters, before: history.olderThan })}>
            {t('Tasks.older')} →
          </Link>
        )}
      </div>
      </>}
    </section>
  );
}
