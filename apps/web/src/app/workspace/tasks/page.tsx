import { ParallelWork } from '@/components/tasks/parallel-work';
import { TaskOrder } from '@/components/tasks/task-order';
import { TaskTrail } from '@/components/tasks/trail';
import { mayManage, idSchema, isTaskActive } from '@overdot/core';
import {
  artifactStorageEnabled,
  navigationAllowed,
  webResearchEnabled,
  webSearchEnabled,
} from '@overdot/core/config';
import Link from 'next/link';
import {policies} from '@overdot/db/workspace';
import {PolicyPanel} from '@/components/policy-panel';
import { FlowPanel } from '@/components/flows';
import { flowView, codingRepository, taskRepository } from '@overdot/db/workspace';

import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { RunList, runFilters, type RunQuery } from '@/components/tasks/run-list';
import { RefreshTaskList } from '@/components/tasks/refresh-list';
import { TaskForm } from '@/components/tasks/task-form';
import { ActionDialog } from '@/components/ui/action-dialog';
import { getPreferences } from '@/i18n/request';
import { getDatabase, requireWorkspace } from '@/server/context';

export default async function TasksPage({ searchParams }: { searchParams: Promise<RunQuery> }) {
  const [{ ownerId, scope, repository, models }, t, query, preferences] = await Promise.all([
    requireWorkspace(),
    getTranslations(),
    searchParams,
    getPreferences(),
  ]);
  const { before } = query;
  const filters = runFilters(query);
  if (before !== undefined && !idSchema.safeParse(before).success) notFound();
  const runs = taskRepository(getDatabase(), ownerId);
  const board = query.view === 'board';
  const office = query.view === 'office';
  if (office || board) delete filters.state;
  const [history, agents, codingOptions, projects] = await Promise.all([
    office ? runs.office(filters, scope.actorId===ownerId).then(office=>({tasks:[],office})) :
    board ? runs.board(filters).then(cards => ({ tasks: cards, cards })) : runs.list(typeof before === 'string' ? before : undefined, filters),
    repository.listAgents(),
    codingRepository(getDatabase(), ownerId).delegationOptions(),
    runs.projectOptions(),
  ]);
  const nextAt = history.tasks
    .flatMap((task) => (task.state === 'scheduled' && task.scheduledFor ? [task.scheduledFor] : []))
    .sort()[0];
  return (
    <div className={'mx-auto px-5 py-9 sm:px-8 sm:py-14 ' + (board || office ? 'max-w-400' : 'max-w-220')}>
      <TaskTrail scope={scope.actorId + '.' + ownerId} origin />
      <RefreshTaskList
        board={board || office}
        active={('office' in history && history.office.rows.some(row=>row.active>0)) || history.tasks.some((task) => task.state !== 'scheduled' && isTaskActive(task.state))}
        nextAt={nextAt}
      />
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">{t('Tasks.headline')}</h1>
        <Link prefetch={false} href="/workspace/tasks/monitor" className="ms-auto text-sm font-medium hover:underline">{t('Monitor.title')}</Link>
        <Link href="/workspace/approvals" className="mr-2 text-sm font-medium hover:underline">{t('Supervision.inbox')}</Link>
        <ActionDialog label={t('Hub.newTask')} primary wide>
          <p className="mb-3 text-sm text-muted-foreground">{t('Tasks.intro')}</p>
          <TaskForm
            agents={agents}
            models={models}
            codingOptions={codingOptions}
            allowNavigation={navigationAllowed()}
            allowResearch={webResearchEnabled()}
            allowSearch={webSearchEnabled()}
            documents={!!artifactStorageEnabled()}
          />
        </ActionDialog>
      </header>
      {(scope.actorId===ownerId||mayManage(scope))&&<TaskOrder/>}
      {scope.actorId===ownerId&&<ParallelWork agents={agents.map(({id,name})=>({id,name}))} projects={projects}/>}
      {mayManage(scope)&&<PolicyPanel team={!!scope.organizationId} rows={await policies(getDatabase(),ownerId,scope.actorId)??[]} agents={agents.map(({id,name})=>({id,name:name??t('Agents.defaultName')}))} projects={projects}/>}
      {mayManage(scope) && (
        <FlowPanel team={!!scope.organizationId}
          data={await flowView(getDatabase(), ownerId)}
          agents={agents.map(({ id, name }) => ({ id, name }))}
          research={!scope.organizationId&&webResearchEnabled()}
        />
      )}
      <RunList
        office={'office' in history ? history.office : undefined}
        officeKey={scope.actorId + '.' + ownerId}
        manage={scope.actorId===ownerId || mayManage(scope)}
        history={'cards' in history || 'office' in history ? { tasks: [] } : history}
        cards={'cards' in history ? history.cards : undefined}
        projects={projects}
        agents={agents}
        filters={filters}
        before={typeof before === 'string' ? before : undefined}
        timeZone={preferences.timeZone}
      />
    </div>
  );
}
