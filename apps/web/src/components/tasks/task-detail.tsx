'use client';
import { ProgressWarning } from './progress-warning';

import { Evidence } from '../files/evidence';
import { Ban, Hash } from 'lucide-react';
import Link from 'next/link';
import { type ApiError, type ReportMetadata, isTaskActive, isTaskCancellable, maxTaskAttempts, type TaskSnapshot, taskSnapshotSchema, toolTranslationKeys } from '@overdot/core';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { PublicationProposal } from '@/components/publication-proposal';
import { LocalTimestamp } from '@/components/local-timestamp';
import { Button } from '@/components/ui/button';
import { approvalHref } from '@/lib/activity-links';
import { post } from '@/lib/http-client';
import { readSnapshotStream } from '@/lib/turn-stream';
import { TaskStatus, taskEventKeys, taskFailureKeys } from './status';
import { AssistantText } from '../assistant-text';
import { Lessons, Recall } from './lessons';
import { ReportPanel } from './report-panel';
import { RunHistory } from './run-history';
import { ResearchResults } from './research-results';

const activeTask = (task: TaskSnapshot) => isTaskActive(task.state);

export function TaskDetail({ initial, reports = [], configuredTimeZone, documents = false, manage }: { initial: TaskSnapshot; reports?: ReportMetadata[]; configuredTimeZone?: string; documents?: boolean; manage: boolean }) {
  const t = useTranslations();
  const [task, setTask] = useState(initial);
  const [connection, setConnection] = useState(0);
  const [paused, setPaused] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError>();
  const active = activeTask(task);
  const id = task.id;
  const path = `/api/tasks/${id}`;
  const due = task.state === 'scheduled' ? task.scheduledFor : null;
  const title = task.agentName ?? t('Agents.defaultName');
  const dependencyPauses = new Set(task.events.filter(({ kind }) => kind === 'waiting_dependencies').map(({ attemptNumber }) => attemptNumber));
  const duration = (started: string, finished: string) => t('Collaboration.duration', { seconds: Math.max(0, Math.round((Date.parse(finished) - Date.parse(started)) / 100) / 10) });
  const receive = useCallback((incoming: TaskSnapshot) => {
    setTask((current) => (incoming.events.at(-1)?.id ?? 0) >= (current.events.at(-1)?.id ?? 0) ? incoming : current);
  }, []);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function watch() {
      let errors = 0;
      while (errors < 5 && !signal.aborted) {
        try {
          const complete = await readSnapshotStream({
            id, path: `${path}/events`, signal, accept: taskSnapshotSchema, active: activeTask, limit: 280_000,
            receive: (snapshot) => { if (!signal.aborted) receive(snapshot); },
          });
          if (complete) return;
          errors = 0;
        } catch {
          errors++;
        }
        if (!signal.aborted) await new Promise((resolve) => window.setTimeout(resolve, 450));
      }
      if (!signal.aborted) setPaused(true);
    }
    const timer = window.setTimeout(() => { void watch(); }, due ? Math.max(0, Date.parse(due) - Date.now()) : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [active, connection, due, id, path, receive]);

  async function cancel() {
    if (pending) return;
    setPending(true);
    setError(undefined);
    const result = await post(`${path}/cancel`, {}, taskSnapshotSchema);
    setPending(false);
    if ('error' in result) setError(result.error);
    else if (result.data.id === id) receive(result.data);
    else setError('unexpected');
  }

  const eligibleProposal = task.state === 'completed' && task.codingRepository?.kind === 'github' && task.codingRepository.enabled && task.attempts.some(({ codingEvidence, codingResult }) =>
    codingEvidence?.plan === 'repository-v1' && codingEvidence.outcome === 'passed' && codingResult?.diff);
  return (
    <>
      <header className="mb-6 rounded-2xl border border-border bg-card p-5 sm:p-6">
        <p className="font-mono text-xs font-semibold tracking-widest text-brand-accent uppercase">{t('Tasks.details')}</p>
        <h1 dir="auto" className="mt-2 text-3xl font-semibold tracking-tight [overflow-wrap:anywhere]">{task.toolWork ? `${t(`Tools.names.${toolTranslationKeys[task.toolWork.tool]}`)} · ${task.toolWork.parameters.code}` : task.title}</h1>
        <p dir="auto" className="mt-2 text-sm text-muted-foreground [overflow-wrap:anywhere]">{task.codingRepository ? `${task.codingRepository.name} · ${t(task.codingMode === 'gateway' ? 'Coding.gatewayMode' : 'Coding.mode')}${task.codingMode === 'gateway' ? ` · ${task.model ?? t('Coding.scripted')}` : ''}` : `${title} · ${task.toolWork ? t('Tools.taskMode') : task.model ?? t(`Agents.${task.provider}`)}`}</p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <TaskStatus state={task.state} live />
          {task.toolWork && <Button asChild size="sm" variant="outline"><Link href="/workspace/integrations">{t('Workspace.integrations')}</Link></Button>}
          {task.toolWork && task.toolWork.state !== 'not_required' && task.state !== 'awaiting_approval' && <Button asChild size="sm" variant="outline"><Link href={approvalHref(id)}>{t('Approvals.headline')}</Link></Button>}
          {task.codingRepository && <Button asChild size="sm" variant="outline"><Link href="/workspace/coding">{t('Coding.headline')}</Link></Button>}
          {task.parentId && <Button asChild size="sm" variant="outline"><Link href={`/workspace/tasks/${task.parentId}`}>{t('Collaboration.parent')}</Link></Button>}
          {task.conversationId && <Button asChild size="sm" variant="outline"><Link href={`/workspace/conversations/${task.conversationId}`}>{t('Collaboration.conversation')}</Link></Button>}
          {manage && isTaskCancellable(task.state) && <Button type="button" variant="outline" size="sm" disabled={pending} onClick={cancel}><Ban aria-hidden="true" />{t(pending ? 'Tasks.cancelling' : 'Tasks.cancel')}</Button>}
        </div>
        {task.state === 'awaiting_approval' && <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-attention p-3 text-sm text-warning">
          <p className="min-w-0 flex-1">{t(manage ? 'Activity.approvalBlocker' : 'Activity.readOnlyBlocker')}</p>
          <Button asChild size="sm" variant="outline"><Link href={approvalHref(id)}>{t('Activity.review')}</Link></Button>
        </div>}
        {task.state === 'waiting_dependencies' && <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-attention p-3 text-sm text-warning">
          <p className="min-w-0 flex-1">{t('Activity.dependenciesBlocker')}</p>
          {!!task.children.length && <Button asChild size="sm" variant="outline"><a href="#delegation-tree">{t('Collaboration.tree')}</a></Button>}
        </div>}
        {error && <p role="alert" className="mt-3 text-sm text-danger">{t(`Errors.${error}`)}</p>}
        <div className="mt-4 grid gap-2 border-t border-border pt-4 text-sm">
          <p className="font-semibold">{t('Tasks.objective')}</p>
      <ProgressWarning task={task}/>
          <p dir="auto" className="whitespace-pre-wrap [overflow-wrap:anywhere]">{task.objective}</p>
          <p className="text-xs text-muted-foreground">{t('Tasks.created')} · <LocalTimestamp value={task.createdAt} configuredTimeZone={configuredTimeZone} /></p>
          {task.codingMode === 'gateway' && <p className="text-xs text-muted-foreground">{t('Workspace.agent')} · {title}</p>}
          {task.codingRepository && <p className="font-mono text-xs text-muted-foreground [overflow-wrap:anywhere]">{t('Coding.base')} · {task.codingRepository.revision}</p>}
          {task.codingConsent && <p className="font-mono text-xs text-muted-foreground [overflow-wrap:anywhere]">{t('Coding.consentRevision')} · {task.codingConsent.revision}</p>}
          {task.scheduledFor && <p className="text-xs text-muted-foreground">{t('Schedule.due')} · <LocalTimestamp value={task.scheduledFor} configuredTimeZone={configuredTimeZone} /></p>}
          {task.finishedAt && <p className="text-xs text-muted-foreground">{duration(task.createdAt, task.finishedAt)}</p>}
          {task.deadlineAt && <p className="text-xs text-muted-foreground">{t('Collaboration.deadline')} · <LocalTimestamp value={task.deadlineAt} configuredTimeZone={configuredTimeZone} /></p>}
          {task.state === 'retry_wait' && <p className="text-xs text-muted-foreground">{t('Tasks.retryAt')} · <LocalTimestamp value={task.availableAt} configuredTimeZone={configuredTimeZone} /></p>}
        </div>
      </header>
      <RunHistory task={task} reports={reports} zone={configuredTimeZone} />
      {active && paused && (
        <div className="mb-5 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-sidebar p-3 text-sm text-muted-foreground">
          <span role="status">{t('Tasks.interruptedStream')}</span><Button type="button" size="sm" variant="outline" onClick={() => { setPaused(false); setConnection((prior) => prior + 1); }}>{t('Tasks.reconnect')}</Button>
        </div>
      )}
      {(!!task.research.length || task.search) && <ResearchResults sources={task.research} search={task.search} configuredTimeZone={configuredTimeZone} save={manage && task.state === 'completed' && task.project ? { lane: 'task', id } : undefined} />}
      {!!task.children.length && <section aria-labelledby="delegation-tree" className="mb-5 min-w-0 rounded-2xl border border-border bg-card p-5 sm:p-6">
        <h2 id="delegation-tree" className="text-xl font-semibold tracking-tight">{t('Collaboration.tree')}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t('Collaboration.progress', { settled: task.children.filter((child) => !isTaskActive(child.state)).length, total: task.children.length })}</p>
        <ol className="mt-3 grid gap-2 border-l border-input pl-3">
          {task.children.map((child) => (
            <li key={child.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-3">
              <div className="min-w-0">
                <Link href={`/workspace/tasks/${child.id}`} className="text-sm font-semibold underline [overflow-wrap:anywhere]">{child.title}</Link>
                <p className="text-xs text-muted-foreground" dir="auto">{child.agentName ?? t('Agents.defaultName')}{child.finishedAt ? ` · ${duration(child.createdAt, child.finishedAt)}` : ''}</p>
                {child.coding && child.finishedAt && <p className="text-xs text-muted-foreground">{t('Coding.changedFiles', { count: child.coding.changedFiles })} · {t(`Coding.outcomeShort.${child.coding.protectedOutcome === 'not_run' ? 'notRun' : child.coding.protectedOutcome}`)}</p>}
              </div>
              <TaskStatus state={child.state} />
            </li>
          ))}
        </ol>
      </section>}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)]">
        <section aria-labelledby="attempts-heading" className="min-w-0 rounded-2xl border border-border bg-card p-5 sm:p-6">
          <h2 id="attempts-heading" className="text-xl font-semibold tracking-tight">{t('Tasks.attempts')}</h2>
          {task.toolUses > 0 && <p className="mt-1 text-xs text-muted-foreground">{t('Collaboration.toolUsage', { used: task.toolUses, limit: task.toolLimit })}</p>}
          {task.attempts.length ? (
            <ol reversed className="mt-4 grid gap-3">
              {[...task.attempts].reverse().map((attempt) => (
                <li key={attempt.number} className="min-w-0 rounded-xl border border-border p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold">{t('Tasks.attempt', { number: attempt.number, total: maxTaskAttempts })}</h3>
                    <TaskStatus state={attempt.state === 'suspended' && dependencyPauses.has(attempt.number) ? 'dependencies_pause' : attempt.state} />
                  </div>
                  <p className="mt-1.5 text-xs text-muted-foreground"><LocalTimestamp value={attempt.startedAt} configuredTimeZone={configuredTimeZone} />{attempt.finishedAt ? ` · ${duration(attempt.startedAt, attempt.finishedAt)}` : ''}</p>
                  {attempt.modelRequests > 0 && <p className="mt-2 text-xs text-muted-foreground">{t('Collaboration.modelRequests', { count: attempt.modelRequests })}{attempt.usage?.inputTokens != null && attempt.usage.outputTokens != null
                    ? ` · ${t('Collaboration.tokens', { input: attempt.usage.inputTokens, output: attempt.usage.outputTokens })}` : ` · ${t('Collaboration.usageUnavailable')}`}</p>}
                  {attempt.documentPages?.map(source => <Evidence key={source.id} source={source} subject={id} attempt={attempt.number}/>)}
                  {attempt.failure && <p className="mt-2 text-sm text-danger">{t(`Tasks.failure.${taskFailureKeys[attempt.failure]}`)}</p>}
                  {attempt.wordCount !== null && <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-muted-foreground"><Hash className="size-3.5 text-brand-accent" aria-hidden="true" /> {t('Chat.tool')} · {t('Chat.words', { count: attempt.wordCount })}</p>}
                  {attempt.catalogResult?.reference != null && <p className="mt-2 text-sm text-brand-accent">{t('Tools.referenceResult', { code: attempt.catalogResult.code, value: attempt.catalogResult.reference })}</p>}
                  {!!attempt.codingActivity.length && <ol className="mt-3 list-disc space-y-1 pl-4 text-sm text-muted-foreground">
                    {attempt.codingActivity.map((kind, index) => <li key={`${kind}-${index}`}> {t(`Coding.activity.${kind}`)}</li>)}
                  </ol>}
                  {task.codingRequests.some(({ attempt: number }) => number === attempt.number) && <div className="mt-3 grid gap-1.5 border-t border-border pt-3">
                    <h4 className="text-sm font-semibold">{t('Coding.meter')}</h4>
                    <p className="text-xs text-muted-foreground">{t('Coding.meterHint')}</p>
                    <ol className="grid list-decimal gap-1 pl-4 text-xs text-muted-foreground">{task.codingRequests.filter(({ attempt: number }) => number === attempt.number).map(({ sequence, reserved, state, usage }) =>
                      <li key={sequence}>{t(`Coding.requestState.${state}`)} · {t('Coding.reserved', { tokens: reserved })}{usage?.inputTokens != null && usage.outputTokens != null
                        ? ` · ${t('Collaboration.tokens', { input: usage.inputTokens, output: usage.outputTokens })}` : ` · ${t('Collaboration.usageUnavailable')}`}
                        {usage?.cachedInputTokens != null && ` · ${t('Coding.cached', { tokens: usage.cachedInputTokens })}`}{usage?.reasoningTokens != null && ` · ${t('Coding.reasoned', { tokens: usage.reasoningTokens })}`}</li>)}</ol>
                  </div>}
                  {attempt.codingResult && <div className="mt-4 grid min-w-0 gap-2 border-t border-border pt-3">
                    <h4 className="text-sm font-semibold">{t('Coding.candidate')}{attempt.codingResult.runtime === 'pi-fixture' && ` · ${attempt.codingResult.changedFile}`}</h4>
                    <p className="text-xs text-muted-foreground">{t('Coding.untrusted')}</p>
                    {attempt.codingResult.runtime === 'pi-gateway' && !!attempt.codingResult.changedFiles.length && <ul className="grid list-disc gap-1 pl-4 font-mono text-xs [overflow-wrap:anywhere]">{attempt.codingResult.changedFiles.map((name) => <li key={name}>{name}</li>)}</ul>}
                    <pre dir="ltr" tabIndex={0} aria-label={t('Coding.candidate')} className="max-h-72 overflow-auto rounded-lg border border-border bg-sidebar p-3 text-xs focus-visible:ring-2 focus-visible:ring-ring"><code>
                      {attempt.codingResult.diff ? attempt.codingResult.diff.split('\n').map((line, index) => <span key={index} className={line.startsWith('+') && !line.startsWith('+++') ? 'bg-brand-accent/15' : line.startsWith('-') && !line.startsWith('---') ? 'bg-danger/10' : ''}>{line}{'\n'}</span>) : t('Coding.noChanges')}
                    </code></pre>
                    <h4 className="text-sm font-semibold">{t('Coding.testOutput')}</h4>
                    <pre dir="ltr" className="max-h-48 overflow-auto rounded-lg bg-sidebar p-3 text-xs whitespace-pre-wrap [overflow-wrap:anywhere]">{attempt.codingResult.testOutput || t('Coding.noTestOutput')}</pre>
                    {attempt.state === 'completed' && !!attempt.codingResult.diff && <Button asChild size="sm" variant="outline" className="w-fit"><a href={`/api/coding/artifacts/${task.id}`}> {t('Coding.download')}</a></Button>}
                  </div>}
                  {attempt.codingResult?.runtime === 'pi-gateway' && <div className="mt-4 grid min-w-0 gap-2 border-t border-border pt-3">
                    <h4 className="text-sm font-semibold">{t('Coding.protectedHeading')}</h4>
                    <p className="text-xs text-muted-foreground">{t('Repository.localTrust')}</p>
                    {attempt.codingEvidence ? <><p className="text-sm">{t(`Coding.protectedOutcome.${attempt.codingEvidence.outcome}`, { passed: attempt.codingEvidence.passed, checks: attempt.codingEvidence.checks })}</p>
                      <dl className="grid gap-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                        {(['plan', 'baseline', 'environment', 'policySha256', 'candidateSha256', 'artifactSha256'] as const).map((field) => <div key={field}><dt className="inline font-semibold">{t(`Coding.evidenceField.${field}`)}: </dt><dd className="inline font-mono" dir="ltr">{attempt.codingEvidence?.[field]}</dd></div>)}
                      </dl></> : <p className="text-sm text-muted-foreground">{t('Coding.protectedOutcome.notRun')}</p>}
                  </div>}
                  <Recall items={attempt.recall}/>
                  {attempt.reply && !task.codingRepository && (
                    <div className="mt-3 grid gap-1 border-t border-border pt-3">
                      <h4 className="text-xs font-semibold text-muted-foreground">{t(attempt.state === 'completed' ? 'Tasks.result' : 'Tasks.inProgressOutput')}</h4>
                      <AssistantText text={task.toolWork?.result ? (task.toolWork.result.reference === null ? t('Tools.recorded', { code: task.toolWork.result.code }) : t('Tools.referenceResult', { code: task.toolWork.result.code, value: task.toolWork.result.reference })) : attempt.reply} />
                    </div>
                  )}
                </li>
              ))}
            </ol>
          ) : <p className="mt-3 text-sm text-muted-foreground">{t('Tasks.noAttempts')}</p>}
        </section>
        <section aria-labelledby="activity-heading" className="rounded-2xl border border-border bg-sidebar p-5 sm:p-6">
          <h2 id="activity-heading" className="text-xl font-semibold tracking-tight">{t('Tasks.activity')}</h2>
          <ol className="mt-4 grid gap-3 border-l border-input pl-3.5">
            {task.events.map((event) => (
              <li key={event.id} className="grid gap-1">
                <p className="text-sm font-medium">{t(`Tasks.event.${taskEventKeys[event.kind]}`)}</p>
                <p className="text-xs text-muted-foreground"><LocalTimestamp value={event.createdAt} configuredTimeZone={configuredTimeZone} /></p>
              </li>
            ))}
          </ol>
        </section>
      </div>
      {task.state==='completed' && manage && !task.codingRepository && !task.parentId && !task.toolWork && !task.scheduledFor && <Lessons key={task.id} id={task.id} auto={!!task.learn} project={!!task.project}/>}
      {task.state === 'completed' && !task.codingRepository && <ReportPanel taskId={task.id} initial={reports} documents={documents} manage={manage} />}
      {manage && eligibleProposal && <PublicationProposal taskId={task.id} />}
    </>
  );
}
