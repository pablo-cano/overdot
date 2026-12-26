import {fieldReviews,connectorRepository} from '@overdot/db/workspace';
import { ActionDialog } from '@/components/ui/action-dialog';
import { ProjectGithub } from '@/components/projects/project-github';
import { ProjectTabs } from '@/components/projects/project-tabs';
import { TabsContent } from '@/components/ui/tabs';
import { ProjectTeam } from '@/components/projects/team';
import { ProjectMark } from '@/components/workspace-nav';
import { idSchema, knowledgeSearchSchema, mayManage, projectLimits } from '@overdot/core';
import { deploymentPolicy, artifactStorageEnabled, transcriptionEnabled, navigationAllowed,webResearchEnabled, webSearchEnabled } from '@overdot/core/config';
import { projectAccess, knowledgeRepository, projectRepository, studioRepository } from '@overdot/db/workspace';
import { ArrowLeft, ArrowUpRight, Network, Search } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { ProjectFiles } from '@/components/files/file-shelf';
import { filesFor } from '@/server/files';
import { NewConversation } from '@/components/new-conversation';
import { KnowledgeEditor } from '@/components/projects/knowledge-editor';
import { PageLinks } from '@/components/projects/page-links';
import { ProjectEditor } from '@/components/projects/project-editor';
import { TaskStatus } from '@/components/tasks/status';
import { TaskForm } from '@/components/tasks/task-form';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/fields';
import { getDatabase, requireWorkspace } from '@/server/context';

export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ chats?: string; jobs?: string; q?: string | string[]; before?: string | string[] }>;
}) {
  const [{ ownerId, repository, models, scope }, { projectId }, { q, before, chats, jobs: taskQuery }, t] =
    await Promise.all([requireWorkspace(), params, searchParams, getTranslations()]);
  const search = knowledgeSearchSchema.safeParse(q ?? '');
  const chat = knowledgeSearchSchema.safeParse(chats ?? '');
  const job = knowledgeSearchSchema.safeParse(taskQuery ?? '');
  if (!chat.success || !job.success) notFound();
  const cursor = idSchema.optional().safeParse(before);
  if (!idSchema.safeParse(projectId).success || !search.success || !cursor.success) notFound();
  const db = getDatabase();
  const projectScope = projectRepository(db, ownerId);
  const project = await projectScope.find(projectId);
  if (!project) notFound();
  const documents = !!artifactStorageEnabled();
  const manage = mayManage(scope);
  const [available, { entries, olderThan }, { threads, jobs }, files, team, access] = await Promise.all([
    repository.listAgents(),
    knowledgeRepository(db, ownerId, projectId).list(search.data, cursor.data),
    projectScope.recentWork(projectId, chat.data, job.data),
    documents ? filesFor(ownerId).list({ projectId }) : Promise.resolve([]),
    studioRepository(db, ownerId).team(projectId),
    deploymentPolicy().localCoding ? projectAccess(db,ownerId).settings(projectId,manage) : null,
  ]);
  if (!team) notFound();
  const rank = (id: string) =>
    team.members.find((m) => m.agentId === id)?.coordinator ? 0 : team.members.some((m) => m.agentId === id) ? 1 : 2;
  const agents = [...available].sort((a, b) => rank(a.id) - rank(b.id));
  const path = `/workspace/projects/${projectId}`;
  const query = new URLSearchParams(search.data ? { q: search.data } : {});
  const latest = query.size ? `${path}?${query}` : path + '#knowledge';
  if (olderThan) query.set('before', olderThan);

  function workSearch(field: 'chats' | 'jobs', value: string) {
    const label = t(field === 'chats' ? 'Focus.chatSearch' : 'Focus.taskSearch');
    return (
      <form action={path} method="get" className="my-4 flex flex-wrap items-center gap-2">
        <Input
          name={field}
          type="search"
          defaultValue={value}
          aria-label={label}
          placeholder={label}
          maxLength={projectLimits.search}
          className="min-w-36 flex-1"
        />
        <Button variant="outline">
          <Search />
          {t('Knowledge.searchButton')}
        </Button>
        {value && (
          <Button asChild variant="ghost">
            <Link href={path + '#' + (field === 'chats' ? 'chat' : 'projectTasks')}>{t('Knowledge.clearSearch')}</Link>
          </Button>
        )}
      </form>
    );
  }

  return (
    <div className="mx-auto max-w-250 px-5 py-7 sm:px-8 sm:py-12">
      <Button asChild size="sm" variant="ghost" className="mb-4">
        <Link href="/workspace/projects">
          <ArrowLeft aria-hidden="true" />
          {t('Projects.back')}
        </Link>
      </Button>
      <header className="mb-4">
        <h1
          dir="auto"
          className="flex items-center gap-3 text-3xl font-semibold tracking-[-0.04em] [overflow-wrap:anywhere]"
        >
          <ProjectMark agents={agents} members={project.members} />
          {project.name}
        </h1>
        {project.objective && (
          <p
            dir="auto"
            className="mt-3 max-w-3xl whitespace-pre-wrap text-sm leading-6 text-muted-foreground [overflow-wrap:anywhere]"
          >
            {project.objective}
          </p>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button asChild size="sm" variant="outline">
            <Link prefetch={false} href={`/workspace/map?project=${projectId}`}><Network aria-hidden="true" />{t('Workspace.map')}</Link>
          </Button>
          {manage && <ActionDialog label={t('Projects.edit')}><ProjectEditor project={project} /></ActionDialog>}
        </div>
      </header>
      <ProjectTabs
        github={!!access}
        documents={documents}
        name={project.name}
        initial={
          q !== undefined || before
            ? 'knowledge'
            : chats !== undefined
              ? 'chat'
              : taskQuery !== undefined
                ? 'projectTasks'
                : 'team'
        }
      >
        <TabsContent value="team">
          <ProjectTeam
            key={team.revision}
            team={team}
            agents={agents.map(({ id, name, appearance, description, provider }) => ({
              id,
              name,
              appearance,
              description,
              provider,
            }))}
            projectId={projectId}
            manage={mayManage(scope)}
          />
        </TabsContent>
        <TabsContent value="chat">
          <section aria-labelledby="project-chat" className="min-w-0 scroll-mt-24 rounded-2xl border bg-card p-4">
            <h2 id="project-chat" className="text-lg font-semibold tracking-tight">
              {t('Projects.recentConversations')}
            </h2>
            <div className="mt-3">
              <ActionDialog label={t('Projects.newConversation')} wide primary>
                <NewConversation
                  agents={agents}
                  models={models}
                  projectId={projectId}
                  allowSearch={webSearchEnabled()}
                  documents={documents}
                  files={files.filter((file) => !file.conversationId)}
                />
              </ActionDialog>
            </div>
            {workSearch('chats', chat.data)}
            {threads.length >= 80 && <p className="text-sm text-muted-foreground">{t('Focus.max', { count: 80 })}</p>}
            {threads.length ? (
              <ul className="grid divide-y">
                {threads.map(({ id, title }) => (
                  <li key={id}>
                    <Link
                      prefetch={false}
                      href={`/workspace/conversations/${id}`}
                      dir="auto"
                      className="block rounded-lg bg-card p-2 text-sm [overflow-wrap:anywhere] hover:underline"
                    >
                      {title}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">{t(chat.data ? 'Focus.empty' : 'Projects.noConversations')}</p>
            )}
          </section>
        </TabsContent>
        <TabsContent value="projectTasks">
          <section aria-labelledby="projectTasks" className="min-w-0 scroll-mt-24 rounded-2xl border bg-card p-4">
            <h2 id="projectTasks" className="scroll-mt-24 text-lg font-semibold tracking-tight">
              {t('Projects.recentTasks')}
            </h2>
            <div className="mt-3">
              <ActionDialog label={t('Projects.newTask')} wide primary>
                <TaskForm
                  connections={scope.actorId!==ownerId?[]:(await connectorRepository(db,ownerId).list()).filter(c=>c.enabled&&c.state==='ready').map(({id,agentId,name,revision})=>({id,agentId,name,revision}))}
                  agents={agents}
                  models={models}
                  projectId={projectId}
                  allowNavigation={navigationAllowed()} allowResearch={webResearchEnabled()}
                  allowSearch={webSearchEnabled()}
                  documents={documents}
                  files={files.filter((file) => !file.conversationId)}
                />
              </ActionDialog>
            </div>
            {workSearch('jobs', job.data)}
            {jobs.length >= 80 && <p className="text-sm text-muted-foreground">{t('Focus.max', { count: 80 })}</p>}
            {jobs.length ? (
              <ul className="grid divide-y">
                {jobs.map(({ id, title, state }) => (
                  <li key={id}>
                    <Link
                      prefetch={false}
                      href={`/workspace/tasks/${id}`}
                      className="group flex flex-wrap items-center gap-2 py-3 text-sm hover:bg-sidebar"
                    >
                      <span
                        dir="auto"
                        className="line-clamp-2 min-w-0 flex-1 [overflow-wrap:anywhere] group-hover:underline"
                      >
                        {title}
                      </span>
                      <TaskStatus state={state} />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">{t(job.data ? 'Focus.empty' : 'Projects.noTasks')}</p>
            )}
            <Link
              className="mt-3 inline-flex text-sm font-medium underline underline-offset-4"
              href={`/workspace/tasks?project=${projectId}`}
            >
              {t('Activity.allRuns')}
            </Link>
          </section>
        </TabsContent>
        <TabsContent value="files">
          {documents && (
            <ProjectFiles
              tools={ownerId===scope.actorId?{agents:available.map(a=>({id:a.id,knowledge:a.knowledgeAccess&&a.provider!=='deterministic',name:a.name??t('Agents.defaultName')})),records:await fieldReviews(db,ownerId,{project:projectId})}:undefined}
              projectId={projectId}
              initial={files}
              manage={mayManage(scope)}
              transcription={transcriptionEnabled()}
            />
          )}
        </TabsContent>
        <TabsContent value="knowledge">
          <section aria-labelledby="project-knowledge" className="rounded-2xl border border-border scroll-mt-24 bg-card p-5">
            <h2 id="project-knowledge" className="text-lg font-semibold tracking-tight">
              {t('Knowledge.headline')}
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">{t('Knowledge.intro')}</p>
            {mayManage(scope) && (
              <div className="mt-3">
                <ActionDialog label={t('Knowledge.add')} wide primary>
                  <KnowledgeEditor projectId={projectId} />
                </ActionDialog>
              </div>
            )}
            <form action={path} method="get" className="mt-5 grid gap-2 border-t border-border pt-4">
              <Label htmlFor="knowledge-search">{t('Knowledge.search')}</Label>
              <div className="flex flex-wrap gap-2">
                <Input
                  id="knowledge-search"
                  name="q"
                  type="search"
                  maxLength={projectLimits.search}
                  defaultValue={search.data}
                  className="max-w-xs"
                />
                <Button type="submit" variant="outline">
                  <Search aria-hidden="true" />
                  {t('Knowledge.searchButton')}
                </Button>
                {search.data && (
                  <Button asChild variant="ghost">
                    <Link href={path + '#knowledge'}>{t('Knowledge.clearSearch')}</Link>
                  </Button>
                )}
              </div>
            </form>
            {entries.length ? (
              <ul className="mt-4 grid gap-2 md:grid-cols-2">
                {entries.map((entry) => (
                  <li key={entry.id}>
                    <Link
                      prefetch={false}
                      href={`${path}/knowledge/${entry.id}`}
                      className="group flex items-start gap-3 rounded-xl border border-border bg-card p-3 hover:border-input"
                    >
                      <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                        <p className="text-xs font-medium text-brand-accent">{t(`Knowledge.kind.${entry.kind}`)}</p>
                        <p dir="auto" className="font-semibold group-hover:underline">
                          {entry.title}
                        </p>
                        <p dir="auto" className="line-clamp-1 text-sm text-muted-foreground">
                          {entry.source.startsWith('http') ? t('Hub.reference') : entry.source}
                        </p>
                      </div>
                      <ArrowUpRight className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 text-sm text-muted-foreground">
                {t(search.data ? 'Knowledge.noResults' : 'Knowledge.empty')}
              </p>
            )}
            <PageLinks latest={before ? latest : undefined} older={olderThan ? `${path}?${query}` : undefined} />
          </section>
        </TabsContent>
        {access && <TabsContent value="github">
          <ProjectGithub projectId={projectId} manage={manage} {...access}
            agents={agents.filter(a=>team.members.some(m=>m.agentId===a.id)).map(({id,name,provider,knowledgeAccess})=>({id,name:name??t('Agents.defaultName'),provider,knowledgeAccess}))} />
        </TabsContent>}
      </ProjectTabs>
    </div>
  );
}
