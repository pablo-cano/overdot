import { mayManage } from '@overdot/core';
import { artifactStorageEnabled, deploymentPolicy } from '@overdot/core/config';
import { githubRepository, projectAccess, projectRepository } from '@overdot/db/workspace';
import { ArrowUpRight, FileUp, Folder, GitBranch, KeyRound } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { GitHubRepositories } from '@/components/github-repositories';
import { SystemSettings } from '@/components/system-settings';
import { ActionDialog } from '@/components/ui/action-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getDatabase, requireWorkspace } from '@/server/context';

export default async function GitHubSettings() {
  const { scope, operator, ownerId } = await requireWorkspace();
  if (!deploymentPolicy().localCoding || !mayManage(scope)) notFound();
  const db = getDatabase();
  const [t, help, connection, { projects, olderThan }, ready] = await Promise.all([
    getTranslations('GitAccess'),
    getTranslations('RepositoryHelp'),
    githubRepository(db, ownerId).inventory(),
    projectRepository(db, ownerId).list(),
    projectAccess(db, ownerId).hasProjectSources(),
  ]);
  const enabled = connection?.enabled;
  const connected = enabled && connection.status === 'ready';
  const documents = !!artifactStorageEnabled();
  function chooseProject(target: 'files' | 'github' | 'knowledge') {
    const label = target === 'github' ? t('choose') : help('localAction');
    return (
      <ActionDialog
        label={label}
        primary={target === 'github'}
        trigger={
          <>
            <Folder aria-hidden="true" />
            {label}
          </>
        }
      >
        <p className="text-sm text-muted-foreground">{target === 'github' ? t('stepThree') : help(target)}</p>
        <ul className="grid min-w-0 divide-y">
          {projects.map(({ name, id }) => (
            <li key={id}>
              <Link
                href={`/workspace/projects/${id}#${target}`}
                className="flex items-center justify-between gap-3 rounded-lg px-2 py-3 text-sm font-medium hover:bg-muted"
              >
                <span className="[overflow-wrap:anywhere]">{name}</span>
                <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" />
              </Link>
            </li>
          ))}
        </ul>
        {(!projects.length || olderThan) && (
          <Button asChild size="sm" variant="outline">
            <Link href="/workspace/projects">{help('projects')}</Link>
          </Button>
        )}
      </ActionDialog>
    );
  }
  return (
    <SystemSettings active="github" heading={t('heading')} intro={help('intro')} help="/docs/github">
      <div className="grid min-w-0 gap-5 text-sm">
        <section className="grid min-w-0 gap-3 rounded-xl bg-muted/65 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-base font-semibold">
              <GitBranch aria-hidden="true" className="size-4" />
              {help('repository')}
            </h3>
            <Badge variant="outline">{connected ? t('ready') : help(enabled ? 'check' : 'off')}</Badge>
          </div>
          <p className="leading-6">
            {ready ? help('assign') : enabled ? help('pick') : help(operator ? 'setup' : 'manager')}
          </p>
          <div className="flex flex-wrap gap-2">
            {ready && chooseProject('github')}
            {operator && (
              <Button asChild size="sm" variant={enabled ? 'outline' : 'default'}>
                <Link href="/workspace/admin/github">{t('admin')}</Link>
              </Button>
            )}
            <Button asChild size="sm" variant="ghost">
              <Link href="/docs/github">
                {t('docs')}
                <ArrowUpRight aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </section>
        {enabled && <GitHubRepositories connection={connection} />}
        <section className="grid min-w-0 gap-3 border-t pt-5">
          <h3 className="flex items-center gap-2 text-base font-semibold">
            <FileUp aria-hidden="true" className="size-4" />
            {help('local')}
          </h3>
          <p className="leading-6 text-muted-foreground">{help(documents ? 'files' : 'knowledge')}</p>
          {chooseProject(documents ? 'files' : 'knowledge')}
        </section>
        <ActionDialog
          label={help('ssh')}
          trigger={
            <>
              <KeyRound aria-hidden="true" />
              {help('ssh')}
            </>
          }
        >
          <p className="text-sm leading-6">{help('answer')}</p>
          <p className="text-sm leading-6 text-muted-foreground">{help('privacy')}</p>
        </ActionDialog>
      </div>
    </SystemSettings>
  );
}
