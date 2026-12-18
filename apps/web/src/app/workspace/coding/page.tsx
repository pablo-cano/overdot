import { ArrowUpRight, ListChecks, MessageSquareText, Files } from 'lucide-react';
import { ActionDialog } from '@/components/ui/action-dialog';
import { isTaskActive } from '@overdot/core';
import { codingUuid } from '@overdot/core/coding';
import { codingRepository, githubRepository } from '@overdot/db/workspace';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { deploymentPolicy } from '@overdot/core/config';
import { notFound } from 'next/navigation';
import { CodingForm } from '@/components/coding-form';
import { GitHubRepositories } from '@/components/github-repositories';
import { CodingProfiles, RepositoryKnowledge, RepositoryReferences } from '@/components/coding-settings';
import { LocalTimestamp } from '@/components/local-timestamp';
import { RefreshTaskList } from '@/components/tasks/refresh-list';
import { TaskStatus } from '@/components/tasks/status';
import { getPreferences } from '@/i18n/request';
import { getDatabase, requireWorkspace } from '@/server/context';

export default async function CodingPage({ searchParams }: { searchParams: Promise<{ repository?: string }> }) {
  if (!deploymentPolicy().localCoding) notFound();
  const [{ ownerId, repository, models }, t, { timeZone }, filter] = await Promise.all([
    requireWorkspace(),
    getTranslations(),
    getPreferences(),
    searchParams,
  ]);
  const store = codingRepository(getDatabase(), ownerId);
  const selected = codingUuid.safeParse(filter.repository).data;
  const [repositories, jobs, bindings, agents, connection] = await Promise.all([
    store.list(),
    store.recent(selected),
    store.profiles(),
    repository.listAgents(),
    githubRepository(getDatabase(), ownerId).inventory(),
  ]);
  const profiles = bindings.map(({ agentId, repositoryId, budget }) => ({ agentId, repositoryId, ...budget }));
  return (
    <div className="mx-auto max-w-220 px-5 py-9 sm:px-8 sm:py-14">
      <h1 className="text-3xl font-semibold tracking-tight">{t('Coding.headline')}</h1>
      <p className="mt-2 mb-6 max-w-3xl text-muted-foreground">{t('Hub.codeIntro')}</p>
      <section aria-label={t('Exchange.howCode')} className="mb-6 grid gap-4 rounded-2xl bg-sidebar p-5">
        <ol className="grid gap-4 sm:grid-cols-3">
          {(
            [
              ['one', 'a', MessageSquareText],
              ['two', 'b', Files],
              ['three', 'c', ListChecks],
            ] as const
          ).map(([title, detail, Icon]) => (
            <li key={title} className="flex items-start gap-3 sm:grid sm:gap-2">
              <Icon size={18} className="shrink-0" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold">{t(`Exchange.steps.${title}`)}</h2>
                <p className="mt-1 text-sm leading-5 text-muted-foreground">{t(`Exchange.steps.${detail}`)}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-t pt-4 text-sm">
          <p className="max-w-lg leading-6">{t('Exchange.codeExample')}</p>
          <Link className="inline-flex items-center gap-1 font-medium underline underline-offset-4" href="/docs/coding">
            {t('Exchange.codeHelp')} <ArrowUpRight size={14} />
          </Link>
        </div>
      </section>
      <RefreshTaskList active={jobs.some(({ state }) => isTaskActive(state))} />
      <div className="grid items-start gap-5">
        {repositories.length ? (
          <div className="grid gap-3">
            {repositories.every((row) => !row.generic) && !profiles.length && (
              <p className="text-sm text-muted-foreground">{t('Exchange.demo')}</p>
            )}
            <ActionDialog wide primary label={t('Coding.create')}>
              <CodingForm
                key={selected}
                repositories={[...repositories].sort((a, b) => Number(b.id === selected) - Number(a.id === selected))}
                profiles={profiles}
                agents={agents}
                models={models}
              />
            </ActionDialog>
          </div>
        ) : (
          <div className="grid justify-items-start gap-3 rounded-xl border p-5 text-sm leading-6">
            <p>{t('Exchange.codeWaiting')}</p>
            <Link href="/workspace" className="rounded-full bg-primary px-4 py-2 font-semibold text-primary-foreground">
              {t('Exchange.chat')}
            </Link>
          </div>
        )}
        <section aria-labelledby="coding-history" className="min-w-0 rounded-xl border border-border bg-sidebar p-5">
          <h2 id="coding-history" className="text-xl font-semibold">
            {t('Coding.history')}
          </h2>
          {selected && (
            <Link href="/workspace/coding" className="text-sm underline">
              {t('Repository.allHistory')}
            </Link>
          )}
          {jobs.length ? (
            <ul className="mt-3 grid gap-2">
              {jobs.map((entry) => (
                <li key={entry.id} className="grid gap-1 rounded-lg border border-border bg-card p-3">
                  <Link
                    href={`/workspace/tasks/${entry.id}`}
                    className="line-clamp-2 text-sm font-semibold underline-offset-4 hover:underline [overflow-wrap:anywhere]"
                  >
                    {entry.title}
                  </Link>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <TaskStatus state={entry.state} />
                    <LocalTimestamp value={entry.createdAt} configuredTimeZone={timeZone} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">{t('Coding.noHistory')}</p>
          )}
        </section>
        <details className="min-w-0 border-t py-4 text-sm">
          <summary className="cursor-pointer font-semibold">{t('Hub.advanced')}</summary>
          <div className="mt-4 grid min-w-0 gap-4">
            <p className="text-sm leading-6 text-muted-foreground ">{t('Coding.intro')}</p>
            <section className="min-w-0 rounded-xl border border-border bg-card p-5 ">
              <h2 className="text-xl font-semibold">{t('Repository.registered')}</h2>
              {repositories.length > 0 ? (
                <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                  {repositories.map((repo) => (
                    <li
                      key={repo.id}
                      className="min-w-0 rounded-lg border border-border p-3 text-sm [overflow-wrap:anywhere]"
                    >
                      <p className="font-semibold">
                        {repo.name} · {t(repo.githubSource ? 'Repository.github' : 'Repository.local')}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {repo.branch ?? t('Coding.detached')} ·{' '}
                        {repo.policyTitle ?? t(repo.protectedPlan ? 'Coding.hasPlan' : 'Coding.noPlan')}
                      </p>
                      <p className="font-mono text-xs break-all" dir="ltr">
                        {repo.revision}
                      </p>
                      <Link href={`/workspace/coding?repository=${repo.id}`} className="mt-1 inline-block underline">
                        {t('Repository.revisionHistory')}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">{t('Coding.noRepositories')}</p>
              )}
            </section>
            <GitHubRepositories connection={connection} />
            {!!repositories.length && (
              <>
                <CodingProfiles repositories={repositories} profiles={profiles} agents={agents} models={models} />
                <RepositoryKnowledge repositories={repositories} />
                <RepositoryReferences repositories={repositories} />
              </>
            )}
          </div>
        </details>
      </div>
    </div>
  );
}
