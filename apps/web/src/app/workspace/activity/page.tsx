import { toolTranslationKeys } from '@overdot/core';
import { noticeRepository, publicationRepository, taskRepository, toolWorkRepository } from '@overdot/db/workspace';
import Link from 'next/link';
import { getNow, getTranslations } from 'next-intl/server';
import { LocalTimestamp } from '@/components/local-timestamp';
import { RunList, runFilters, type RunQuery } from '@/components/tasks/run-list';
import { getPreferences } from '@/i18n/request';
import { approvalHref, noticeHref, publicationHref } from '@/lib/activity-links';
import { getDatabase, requireWorkspace } from '@/server/context';

const panel = 'min-w-0 space-y-3 rounded-xl border bg-card p-4 sm:p-5';
const link = 'font-medium text-brand-accent underline underline-offset-4 [overflow-wrap:anywhere]';

export default async function ActivityPage({ searchParams }: { searchParams: Promise<RunQuery> }) {
  const [{ ownerId, user, repository }, t, { timeZone }, clock] = await Promise.all([
    requireWorkspace(),
    getTranslations(),
    getPreferences(),
    getNow(),
  ]);
  const db = getDatabase();
  const query = await searchParams;
  const filters = runFilters(query);
  const before = typeof query.before === 'string' ? query.before : undefined;
  const [notices, approvals, publications, history, agents] = await Promise.all([
    noticeRepository(db, user.id).list(ownerId),
    toolWorkRepository(db, ownerId).list(),
    publicationRepository(db, ownerId).list(),
    taskRepository(db, ownerId).list(before, filters),
    repository.listAgents(),
  ]);
  const now = clock.getTime();
  const pending = [
    ...approvals.flatMap((action) =>
      action.state === 'pending' &&
      action.taskState === 'awaiting_approval' &&
      action.expiresAt &&
      Date.parse(action.expiresAt) > now
        ? [
            {
              href: approvalHref(action.id),
              title: `${t(`Tools.names.${toolTranslationKeys[action.tool]}`)} · ${action.parameters.code}`,
              expiresAt: action.expiresAt,
            },
          ]
        : [],
    ),
    ...publications.flatMap((action) =>
      action.state === 'pending' && action.expiresAt.getTime() > now
        ? [{ href: publicationHref(action.id), title: action.parameters.title, expiresAt: action.expiresAt.toISOString() }]
        : [],
    ),
  ]
    .sort((a, b) => a.expiresAt.localeCompare(b.expiresAt))
    .slice(0, 8);
  return (
    <div className="mx-auto grid max-w-250 gap-4 px-4 py-6 sm:px-7 sm:py-9">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t('Activity.heading')}</h1>
        <p className="text-sm text-muted-foreground">{t('Activity.intro')}</p>
      </header>
      <div className="grid min-w-0 items-start gap-5">
        <RunList activity agents={agents} history={history} timeZone={timeZone} filters={filters} before={before} />
        <div className="grid min-w-0 gap-4 lg:grid-cols-2">
          <section aria-labelledby="activity-approvals" className={panel}>
            <h2 id="activity-approvals" className="text-lg font-semibold">
              {t('Activity.decisions')}
            </h2>
            {pending.length ? (
              <ul className="grid divide-y">
                {pending.map((action) => (
                  <li key={action.href} className="space-y-1 py-2 text-sm">
                    <Link href={action.href} dir="auto" className={link} prefetch={false}>
                      {action.title}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {t('Approvals.expires')} · <LocalTimestamp value={action.expiresAt} configuredTimeZone={timeZone} />
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">{t('Activity.noDecisions')}</p>
            )}
            <Link href="/workspace/approvals" className={link}>
              {t('Activity.allApprovals')}
            </Link>
          </section>
          <section aria-labelledby="activity-inbox" className={panel}>
            <h2 id="activity-inbox" className="text-lg font-semibold">
              {t('Activity.notifications')}
            </h2>
            {notices.length ? (
              <ul className="grid divide-y">
                {notices.slice(0, 5).map((notice) => (
                  <li key={notice.id} className="flex flex-wrap items-baseline justify-between gap-1 py-2 text-sm">
                    <Link href={noticeHref(notice)} className={link} prefetch={false}>
                      {t(`Notices.kind.${notice.kind}`)}
                      {history.tasks.find((x) => x.id === notice.taskId)?.title && (
                        <span className="block max-w-64 truncate font-normal text-muted-foreground">
                          {history.tasks.find((x) => x.id === notice.taskId)?.title}
                        </span>
                      )}
                    </Link>
                    <LocalTimestamp value={notice.createdAt} configuredTimeZone={timeZone} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">{t('Notices.empty')}</p>
            )}
            <Link href="/workspace/notifications" className={link}>
              {t('Activity.openInbox')}
            </Link>
          </section>
        </div>
      </div>
    </div>
  );
}
