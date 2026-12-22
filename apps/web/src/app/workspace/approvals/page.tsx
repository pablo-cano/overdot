import { TaskTrail } from '@/components/tasks/trail';
import { idSchema, mayManage, toolTranslationKeys } from '@overdot/core';
import { FlowCard } from '@/components/flows';
import { decisionView, publicationRepository, toolWorkRepository } from '@overdot/db/workspace';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { ApprovalControls } from '@/components/approval-controls';
import { LocalTimestamp } from '@/components/local-timestamp';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { getDatabase, requireWorkspace } from '@/server/context';

export default async function ApprovalsPage({searchParams}:{searchParams:Promise<{decision?:string}>}) {
  const decision=idSchema.safeParse((await searchParams).decision).data;
  const { ownerId, scope } = await requireWorkspace();
  const manage = mayManage(scope);
  const inbox = !decision && scope.actorId === ownerId ? await decisionView(getDatabase(), ownerId) : null;
  const [approvals, publications, t] = await Promise.all([toolWorkRepository(getDatabase(), ownerId).list(decision), publicationRepository(getDatabase(), ownerId).list(undefined,decision), getTranslations()]);
  return (
    <div className="mx-auto max-w-260 px-5 py-9 sm:px-8 sm:py-14">
      <TaskTrail scope={scope.actorId + '.' + ownerId} />
      <Link href="/workspace/activity" className="mb-3 inline-block text-sm font-medium underline underline-offset-4">{t('Activity.heading')}</Link>
      <h1 className="text-4xl font-bold tracking-tight">{t('Approvals.headline')}</h1>
      <p className="mt-2 mb-7 text-muted-foreground">{t('Approvals.intro')}</p>
      {inbox && <section className="mb-6 grid gap-3">
        <h2 className="text-xl font-semibold">{t('Supervision.inbox')} · {inbox.decisions.length +
          approvals.filter(item => item.state === 'pending').length + publications.filter(item => item.state === 'pending').length}</h2>
        <Link className="text-sm text-muted-foreground hover:underline" href="/workspace/activity">{t('Supervision.summary', inbox.activity)}</Link>
        {inbox.decisions.map(chain => <FlowCard key={chain.id} chain={chain} />)}
      </section>}
      {!manage && <p className="mb-5 text-sm text-muted-foreground">{t('Approvals.readOnly')}</p>}
      {!inbox?.decisions.length && !approvals.length && !publications.length && <p className="text-sm text-muted-foreground">{t('Approvals.empty')}</p>}
      <div className="grid items-start gap-4 xl:grid-cols-2">
        {publications.map(({ id, taskId, state, parameters, fingerprint, expiresAt, receipt }) => <Card key={id} id={`publication-${id}`} className="min-w-0 scroll-mt-20 target:ring-2 target:ring-ring">
          <CardHeader><CardTitle className="[overflow-wrap:anywhere]">{t('Publication.proposal')} · {parameters.title}</CardTitle></CardHeader>
          <CardContent className="grid gap-3 text-sm [overflow-wrap:anywhere]">
            <p>{t(`Publication.states.${state}`)} · {parameters.source.repository.owner}/{parameters.source.repository.name}</p>
            <p className="text-muted-foreground">{t('Publication.limit')}</p>
            <dl className="grid gap-1">
              <div><dt className="font-semibold">{t('Publication.destination')}</dt><dd>{parameters.source.branch} ← {parameters.branch}</dd></div>
              <div><dt className="font-semibold">{t('Coding.base')}</dt><dd className="font-mono text-xs">{parameters.base}</dd></div>
              <div><dt className="font-semibold">{t('Coding.evidenceField.candidateSha256')}</dt><dd className="font-mono text-xs">{parameters.candidate}</dd></div>
              <div><dt className="font-semibold">{t('Coding.evidenceField.artifactSha256')}</dt><dd className="font-mono text-xs">{parameters.artifact}</dd></div>
              <div><dt className="font-semibold">{t('Publication.basis')}</dt><dd>{t('Coding.outcomeShort.passed')} · <code>{parameters.evidence}</code></dd></div>
              <div><dt className="font-semibold">{t('Publication.files')}</dt><dd>{parameters.changedFiles.join(', ')}</dd></div>
              <div><dt className="font-semibold">{t('Publication.description')}</dt><dd dir="auto" className="whitespace-pre-wrap">{parameters.body}</dd></div>
              <div><dt className="font-semibold">{t('Approvals.fingerprint')}</dt><dd className="font-mono text-xs">{fingerprint}</dd></div>
              <div><dt className="font-semibold">{t('Approvals.expires')}</dt><dd><LocalTimestamp value={expiresAt.toISOString()} /></dd></div>
              {receipt.pull && <div><dt className="font-semibold">{t('Publication.receipt')}</dt><dd>#{receipt.pull} · {receipt.commit}</dd></div>}
            </dl>
            {manage && state === 'pending' && <ApprovalControls taskId={id} fingerprint={fingerprint} code={parameters.title} publication />}
            <Link className="font-semibold text-brand-accent underline-offset-4 hover:underline" href={`/workspace/tasks/${taskId}`}>{t('Approvals.openTask')}</Link>
          </CardContent>
        </Card>)}
        {approvals.map((action) => (
          <Card key={action.id} id={`approval-${action.id}`} className="min-w-0 scroll-mt-20 target:ring-2 target:ring-ring"><CardHeader><CardTitle>{t(`Tools.names.${toolTranslationKeys[action.tool]}`)} · {action.parameters.code}</CardTitle></CardHeader>
            <CardContent className="grid gap-3 text-sm">
              <p>{t(`Approvals.states.${action.state === 'not_required' ? 'notRequired' : action.state}`)} · {action.agentName ?? t('Agents.defaultName')}</p>
              <p className="text-muted-foreground">{t('Approvals.impact')}</p>
              <dl className="grid gap-2">
                <div><dt className="font-semibold">{t('Approvals.parameters')}</dt><dd className="[overflow-wrap:anywhere]"><code>{JSON.stringify(action.parameters)}</code></dd></div>
                <div><dt className="font-semibold">{t('Tasks.objective')}</dt><dd dir="auto" className="line-clamp-3 [overflow-wrap:anywhere]">{action.objective}</dd></div>
                {action.proposedByAttempt && <div><dt className="font-semibold">{t('Approvals.sourceAttempt', { attempt: action.proposedByAttempt })}</dt><dd><LocalTimestamp value={action.createdAt} /></dd></div>}
                {action.decidedBy && action.decidedAt && <div><dt className="font-semibold">{t(action.decidedBy === scope.actorId ? 'Approvals.decidedByYou' : 'Approvals.decisionRecorded')}</dt><dd><LocalTimestamp value={action.decidedAt} /></dd></div>}
                <div><dt className="font-semibold">{t('Approvals.fingerprint')}</dt><dd className="font-mono text-xs [overflow-wrap:anywhere]">{action.fingerprint}</dd></div>
                {action.expiresAt && <div><dt className="font-semibold">{t('Approvals.expires')}</dt><dd><LocalTimestamp value={action.expiresAt} /></dd></div>}
                {action.executedAt && <div><dt className="font-semibold">{t('Approvals.executed')}</dt><dd><LocalTimestamp value={action.executedAt} /></dd></div>}
              </dl>
              {manage && action.state === 'pending' && <ApprovalControls taskId={action.id} fingerprint={action.fingerprint} code={action.parameters.code} />}
              <Link className="font-semibold text-brand-accent underline-offset-4 hover:underline" href={`/workspace/tasks/${action.id}`}>{t('Approvals.openTask')}</Link>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
