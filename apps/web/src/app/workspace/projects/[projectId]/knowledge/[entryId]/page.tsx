import { ActionDialog } from '@/components/ui/action-dialog';
import { idSchema, knowledgeVersionSchema } from '@overdot/core';
import { knowledgeRepository } from '@overdot/db/workspace';
import { ArrowLeft, Download } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { LocalTimestamp } from '@/components/local-timestamp';
import { DeleteKnowledge, KnowledgeEditor } from '@/components/projects/knowledge-editor';
import { PageLinks } from '@/components/projects/page-links';
import { Button } from '@/components/ui/button';
import { getPreferences } from '@/i18n/request';
import { getDatabase, requireWorkspace } from '@/server/context';

export default async function KnowledgePage({ params, searchParams }: {
  params: Promise<{ projectId: string; entryId: string }>;
  searchParams: Promise<{ before?: string | string[] }>;
}) {
  const [{ ownerId }, { projectId, entryId }, { before }, preferences, t] = await Promise.all([
    requireWorkspace(), params, searchParams, getPreferences(), getTranslations(),
  ]);
  if (!idSchema.safeParse(projectId).success || !idSchema.safeParse(entryId).success) notFound();
  const cursor = knowledgeVersionSchema.optional().safeParse(before === undefined ? undefined : typeof before === 'string' && /^\d{1,10}$/u.test(before) ? Number(before) : null);
  if (!cursor.success) notFound();
  const result = await knowledgeRepository(getDatabase(), ownerId, projectId).view(entryId, cursor.data);
  if (!result) notFound();
  const { entry, revisions, olderThan } = result;
  const projectPath = `/workspace/projects/${projectId}`;
  const path = `${projectPath}/knowledge/${entry.id}`;
  return (
    <div className="mx-auto max-w-200 px-5 py-7 sm:px-8 sm:py-12">
      <Button asChild size="sm" variant="ghost" className="mb-4"><Link href={projectPath+'#knowledge'}><ArrowLeft aria-hidden="true" />{t('Projects.backToProject')}</Link></Button>
      <article aria-labelledby="entry-title" className="rounded-2xl border border-border bg-card p-5 sm:p-6">
        <p className="text-xs font-semibold tracking-wide text-brand-accent uppercase">{t(`Knowledge.kind.${entry.kind}`)}</p>
        <h1 id="entry-title" dir="auto" className="mt-2 text-3xl font-bold tracking-tight [overflow-wrap:anywhere]">{entry.title}</h1>
        <dl className="mt-4 grid gap-2 border-b border-border pb-4 text-sm">
          <div><dt className="font-semibold">{t('Knowledge.source')}</dt><dd dir="auto" className="text-muted-foreground [overflow-wrap:anywhere]">{entry.source}</dd></div>
          <div><dt className="font-semibold">{t('Knowledge.currentVersion', { version: entry.version })}</dt><dd className="text-muted-foreground"><LocalTimestamp value={entry.updatedAt} configuredTimeZone={preferences.timeZone} /></dd></div>
        </dl>
        <p dir="auto" className="py-5 text-sm leading-6 whitespace-pre-wrap [overflow-wrap:anywhere]">{entry.body}</p>
        <Button asChild size="sm" variant="outline">
          <a href={`/api/projects/${projectId}/knowledge/${entry.id}?download=1`} download><Download aria-hidden="true" />{t('Knowledge.export')}</a>
        </Button>
      </article>
      <div className="mt-4"><ActionDialog wide label={t('Knowledge.edit')}><KnowledgeEditor key={entry.version} projectId={projectId} entry={entry} /></ActionDialog></div>
      <section aria-labelledby="knowledge-history" className="mt-4 grid gap-3 rounded-2xl border border-border bg-sidebar p-5 sm:p-6">
        <h2 id="knowledge-history" className="text-xl font-semibold tracking-tight">{t('Knowledge.history')}</h2>
        {revisions.length ? (
          <ul className="grid gap-2">
            {revisions.map((revision) => (
              <li key={revision.version}>
                <details className="rounded-xl border border-border bg-card p-3 text-sm">
                  <summary className="cursor-pointer font-semibold">{t('Knowledge.previousVersion', { version: revision.version })}</summary>
                  <p className="mt-3 text-xs text-muted-foreground"><LocalTimestamp value={revision.recordedAt} configuredTimeZone={preferences.timeZone} /> · {t(`Knowledge.kind.${revision.kind}`)}</p>
                  <p dir="auto" className="mt-1 font-semibold [overflow-wrap:anywhere]">{revision.title}</p>
                  <p dir="auto" className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{revision.source}</p>
                  <p dir="auto" className="mt-2 leading-6 whitespace-pre-wrap [overflow-wrap:anywhere]">{revision.body}</p>
                </details>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">{t('Knowledge.noHistory')}</p>}
        <PageLinks latest={before ? path : undefined} older={olderThan ? `${path}?before=${olderThan}` : undefined} />
      </section>
      <DeleteKnowledge projectId={projectId} entry={{ id: entry.id, version: entry.version }} />
    </div>
  );
}
