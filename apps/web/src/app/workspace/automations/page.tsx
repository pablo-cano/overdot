import { ActionDialog } from '@/components/ui/action-dialog';
import { idSchema, isTaskActive, mayManage, permitsModel } from '@overdot/core';
import { webResearchEnabled } from '@overdot/core/config';
import {Triggers} from '@/components/studio-tools';
import { toolView,automationRepository, projectRepository } from '@overdot/db/workspace';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { AutomationActions } from '@/components/automation-actions';
import { AutomationForm } from '@/components/automation-form';
import { LocalTimestamp } from '@/components/local-timestamp';
import { RefreshTaskList } from '@/components/tasks/refresh-list';
import { TaskStatus } from '@/components/tasks/status';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { getPreferences } from '@/i18n/request';
import { getDatabase, requireWorkspace } from '@/server/context';

export default async function AutomationsPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const [{ ownerId, repository, models, scope }, { locale, timeZone }, t, { edit }] = await Promise.all([
    requireWorkspace(),
    getPreferences(),
    getTranslations(),
    searchParams,
  ]);
  if (edit && !idSchema.safeParse(edit).success) notFound();
  const db = getDatabase();
  const store = automationRepository(db, ownerId);
  const [items, entry, agents, { projects }] = await Promise.all([
    store.list(),
    edit ? store.find(edit) : undefined,
    repository.listAgents(),
    projectRepository(db, ownerId).list(),
  ]);
  if (edit && !entry) notFound();
  const selected = entry?.automation;
  const manage = mayManage(scope),
    allowResearch = webResearchEnabled();
  const defaultZone = timeZone ?? 'UTC';
  const zones = [...new Set([defaultZone, selected?.timeZone ?? 'UTC', 'UTC', ...Intl.supportedValuesOf('timeZone')])];
  const days = Array.from({ length: 7 }, (_, index) =>
    new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2026, 0, 5 + index)),
  );
  const state = (item: (typeof items)[number]) =>
    item.cancelledAt ? 'archived' : item.emitted >= item.maxRuns ? 'exhausted' : item.enabled ? 'enabled' : 'disabled';
  return (
    <div className="mx-auto max-w-270 px-5 py-9 sm:px-8 sm:py-14">
      <h1 className="text-4xl font-bold tracking-tight">{t('Workspace.automations')}</h1>
      <p className="mt-2 mb-6 text-muted-foreground">{t('Automations.intro')}</p>
      {scope.actorId===ownerId&&<Triggers items={(await toolView(db,ownerId)).triggers}/>}
      <RefreshTaskList
        active={entry?.history.some((row) => row.taskState && isTaskActive(row.taskState)) ?? false}
        nextAt={selected?.nextAt ?? undefined}
      />
      <div className={selected ? 'grid items-start gap-5 lg:grid-cols-[minmax(0,0.75fr)_minmax(0,1.25fr)]' : 'grid gap-4'}>
        <section aria-labelledby="automations-list" className="min-w-0 rounded-xl border border-border bg-sidebar p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="automations-list" className="text-lg font-semibold">
              {t('Automations.list')}
            </h2>
            {manage && (
              <ActionDialog primary wide label={t('Automations.create')}>
                <AutomationForm
                  defaultZone={defaultZone}
                  zones={zones}
                  days={days}
                  projects={projects}
                  allowResearch={allowResearch}
                  agentOptions={agents.map((agent) => ({
                    id: agent.id,
                    label: agent.name ?? t('Agents.defaultName'),
                    disabled: !permitsModel(agent, models),
                    knowledge: agent.provider !== 'deterministic' && agent.knowledgeAccess,
                  }))}
                />
              </ActionDialog>
            )}
          </div>
          {items.length ? (
            <ul className="mt-4 grid gap-2">
              {items.map((item) => (
                <li key={item.id} className="rounded-lg border border-border bg-card p-3">
                  <Link
                    aria-current={item.id === selected?.id ? 'page' : undefined}
                    href={`/workspace/automations?edit=${item.id}`}
                    className="font-medium underline [overflow-wrap:anywhere]"
                  >
                    {item.name}
                  </Link>
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <Badge variant="outline">{t(`Automations.states.${state(item)}`)}</Badge>
                    {t(`Automations.kinds.${item.rule.kind}`)}
                  </p>
                  {item.nextAt && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {t('Automations.next')} · <LocalTimestamp value={item.nextAt} configuredTimeZone={item.timeZone} />
                    </p>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">{t('Automations.empty')}</p>
          )}
        </section>
        <div className="grid min-w-0 gap-4">
          {!manage && (
            <p className="rounded-lg border border-border p-3 text-sm text-muted-foreground">{t('Automations.readOnly')}</p>
          )}
          {entry && selected && (
            <section aria-labelledby="automation-detail" className="min-w-0 rounded-xl border border-border bg-card p-4">
              <h2 id="automation-detail" className="text-xl font-semibold [overflow-wrap:anywhere]">
                {selected.name}
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">
                {t('Automations.next')} ·{' '}
                {selected.nextAt ? (
                  <>
                    <LocalTimestamp value={selected.nextAt} configuredTimeZone={selected.timeZone} /> ({selected.timeZone})
                  </>
                ) : (
                  t('Automations.noNext')
                )}
              </p>
              <p className="mb-3 text-sm text-muted-foreground">
                {t('Automations.used', { used: selected.emitted, limit: selected.maxRuns })}
              </p>
              {selected.researchUrls && (
                <div className="mb-3 space-y-1 text-sm">
                  <h3 className="font-medium">{t('Research.urls')}</h3>
                  <ul className="list-disc ps-5 text-muted-foreground">
                    {selected.researchUrls.map((url) => (
                      <li key={url} dir="ltr" className="[overflow-wrap:anywhere]">
                        {url}
                      </li>
                    ))}
                  </ul>
                  {!allowResearch && <p>{t('Automations.researchOff')}</p>}
                </div>
              )}
              {manage && (
                <AutomationActions item={selected} researchUnavailable={!!selected.researchUrls && !allowResearch} />
              )}
              <h3 className="mt-5 text-base font-semibold">{t('Automations.history')}</h3>
              {entry.history.length ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('Automations.trigger')}</TableHead>
                      <TableHead>{t('Automations.result')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {entry.history.map((run) => (
                      <TableRow key={run.id}>
                        <TableCell>
                          {run.dueAt ? (
                            <LocalTimestamp value={run.dueAt} configuredTimeZone={selected.timeZone} />
                          ) : (
                            <>
                              {t('Automations.manual')} ·{' '}
                              <LocalTimestamp value={run.createdAt} configuredTimeZone={selected.timeZone} />
                            </>
                          )}
                        </TableCell>
                        <TableCell>
                          {run.taskId && run.taskState ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <Link className="underline" href={`/workspace/tasks/${run.taskId}`}>
                                {t('Automations.openTask')}
                              </Link>
                              <TaskStatus state={run.taskState} />
                            </div>
                          ) : (
                            t(`Automations.outcomes.${run.outcome}`)
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">{t('Automations.noHistory')}</p>
              )}
            </section>
          )}
          {manage && selected && !selected.cancelledAt && (
            <ActionDialog key={selected.id} wide label={t('Automations.edit')}>
              <AutomationForm
                key={selected ? `${selected.id}:${selected.version}` : 'new'}
                initial={selected}
                defaultZone={defaultZone}
                zones={zones}
                days={days}
                projects={projects}
                allowResearch={allowResearch}
                agentOptions={agents.map((agent) => ({
                  id: agent.id,
                  label: agent.name ?? t('Agents.defaultName'),
                  disabled: !permitsModel(agent, models),
                  knowledge: agent.provider !== 'deterministic' && agent.knowledgeAccess,
                }))}
              />
            </ActionDialog>
          )}
        </div>
      </div>
    </div>
  );
}
