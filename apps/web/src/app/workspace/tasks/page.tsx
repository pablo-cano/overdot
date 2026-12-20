import { idSchema, isTaskActive } from '@overdot/core';
import {
  artifactStorageEnabled,
  navigationAllowed,
  webResearchEnabled,
  webSearchEnabled,
} from '@overdot/core/config';
import Link from 'next/link';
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
  if (board) delete filters.state;
  const [history, agents, codingOptions, projects] = await Promise.all([
    board ? runs.board(filters).then(cards => ({ tasks: cards, cards })) : runs.list(typeof before === 'string' ? before : undefined, filters),
    repository.listAgents(),
    codingRepository(getDatabase(), ownerId).delegationOptions(),
    runs.projectOptions(),
  ]);
  const nextAt = history.tasks
    .flatMap((task) => (task.state === 'scheduled' && task.scheduledFor ? [task.scheduledFor] : []))
    .sort()[0];
  return (
    <div className={'mx-auto px-5 py-9 sm:px-8 sm:py-14 ' + (board ? 'max-w-400' : 'max-w-220')}>
      <RefreshTaskList
        board={board}
        active={history.tasks.some((task) => task.state !== 'scheduled' && isTaskActive(task.state))}
        nextAt={nextAt}
      />
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">{t('Tasks.headline')}</h1>
        <Link href="/workspace/approvals" className="ml-auto mr-2 text-sm font-medium hover:underline">{t('Supervision.inbox')}</Link>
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
      {scope.actorId === ownerId && (
        <FlowPanel
          data={await flowView(getDatabase(), ownerId)}
          agents={agents.map(({ id, name }) => ({ id, name }))}
          research={webResearchEnabled()}
        />
      )}
      <RunList
        history={'cards' in history ? { tasks: [] } : history}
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
