import { HomeSurface,AdvancedOnly } from '@/components/dot/view';
import { mayManage } from '@overdot/core';
import { decisionView, publicationRepository, toolWorkRepository } from '@overdot/db/workspace';
import { LearningReview } from '@/components/learning-review';
import { learningSignals } from '@overdot/db/workspace';
import {Notices,Opportunities} from '@/components/studio-tools';
import {sourceNotices,opportunities} from '@overdot/db/workspace';
import { idSchema, knowledgeSearchSchema } from '@overdot/core';
import { Folder, ListTodo, MessageCircle, Search, X } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { projectRepository } from '@overdot/db/workspace';
import { BrandMark } from '@/components/brand';
import { AgentAvatar } from '@/components/agent-avatar';
import { FirstModel } from '@/components/welcome/first-model';
import { dictationAvailable } from '@overdot/db/workspace';
import { transcriptionEnabled, artifactStorageEnabled, webSearchEnabled, desktopCommunity, deploymentPolicy } from '@overdot/core/config';
import { NewConversation } from '@/components/new-conversation';
import { getDatabase, requireWorkspace, presentation } from '@/server/context';
import { setupAvailable } from '@/server/setup';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/fields';
import { getPreferences } from '@/i18n/request';

export default async function WorkspacePage({
  searchParams,
}: {
  searchParams: Promise<{ agent?: string; q?: string; day?: string; view?:string }>;
}) {
  const { repository, models, ownerId, scope, invalidSelection, operator } = await requireWorkspace();
  const [{ agent, q, day, view }, agents, t, setup, prefs] = await Promise.all([
    searchParams,
    repository.listAgents(),
    getTranslations(),
    setupAvailable(),
    getPreferences(),
  ]);
  const requested = idSchema.safeParse(agent).data;
  const selected = agents.find((a) => a.id === requested);
  const term = knowledgeSearchSchema.safeParse(q ?? '');
  if (
    (agent !== undefined && !selected) ||
    !term.success ||
    (day &&
      (typeof day !== 'string' ||
        day.startsWith('0000') ||
        !/^\d{4}-\d{2}-\d{2}$/u.test(day) ||
        !Number.isFinite(Date.parse(day)) ||
        new Date(day).toISOString().slice(0, 10) !== day))
  )
    notFound();
  const filtered = !!(term.data || day);
  const simple=!filtered&&view!=='advanced'&&await presentation();
  const dictation=transcriptionEnabled()&&await dictationAvailable(getDatabase(),ownerId);
  const items = selected||simple
    ? []
    : await projectRepository(getDatabase(), ownerId).resume(term.data, day || undefined, prefs.timeZone ?? 'UTC');
  const home=!simple&&!filtered&&!selected&&!invalidSelection;
  const pending=home&&scope.actorId===ownerId?await Promise.all([
    decisionView(getDatabase(),ownerId),toolWorkRepository(getDatabase(),ownerId).list(),publicationRepository(getDatabase(),ownerId).list()
  ]).then(([inbox,tools,publications])=>inbox.decisions.length+tools.filter(row=>row.state==='pending').length+publications.filter(row=>row.state==='pending').length):0;
  const icons = { projects: Folder, tasks: ListTodo, conversations: MessageCircle };
  const date = new Intl.DateTimeFormat(prefs.locale, { dateStyle: 'medium', timeZone: prefs.timeZone ?? 'UTC' });
  const name = selected?.name ?? t('Agents.defaultName');
  const guide=!filtered&&!models.length&&!deploymentPolicy().commercial?
    <FirstModel projects={scope.role==='personal'?(await projectRepository(getDatabase(),ownerId).recent()).map(({id,name})=>({id,name})):[]} personal={scope.role==='personal'} key={ownerId} account={ownerId} operator={operator} setup={setup && !scope.organizationId}
      desktop={desktopCommunity() && process.env.OVERDOT_DESKTOP_TASKS === '1'} />:undefined;
  return (
    <HomeSurface
      advanced={`mx-auto flex max-w-194 flex-col px-4 sm:px-8 ${selected ? 'min-h-[calc(100dvh-4.25rem)] justify-center pt-10 pb-[12dvh]' : 'pt-[clamp(3rem,12vh,9rem)] pb-12'}`}
    >
      {!simple&&<AdvancedOnly>
      <header className="mb-6 text-center">
        {!selected && <BrandMark className="mx-auto mb-2 size-12" />}
        {selected && (
          <AgentAvatar
            motion="welcome"
            agentId={selected.id}
            appearance={selected.appearance}
            className="mx-auto mb-2 size-20 bg-transparent"
          />
        )}
        <h1 className="text-3xl leading-tight font-semibold tracking-[-0.05em] text-balance [overflow-wrap:anywhere] sm:text-4xl">
          {selected ? name : t('Workspace.headline')}
        </h1>
        {selected?.description && (
          <p
            dir="auto"
            className="mx-auto mt-2 line-clamp-2 max-w-md text-sm leading-6 text-muted-foreground [overflow-wrap:anywhere]"
          >
            {selected.description}
          </p>
        )}
      </header>
      {home&&<nav aria-label={t('Workspace.resume')} className="mb-4 flex flex-wrap justify-center gap-2 text-sm">
        {!!pending&&<Link className="rounded-xl bg-primary px-3 py-2 text-primary-foreground" href="/workspace/approvals">{t('Supervision.inbox')} · {pending}</Link>}
        {!!items.length&&<a className="rounded-xl border px-3 py-2" href="#home-resume">{t('Workspace.resume')}</a>}
        {mayManage(scope)&&<Link className="rounded-xl border px-3 py-2" href="/workspace/factory">{t('Workspace.factory')}</Link>}
        <Link className="rounded-xl border px-3 py-2" href="/workspace/tasks?view=office">{t('Office.title')}</Link>
      </nav>}
      {!selected && !filtered && scope.role==='personal' && !deploymentPolicy().commercial && <div className="mb-3 text-center">
        <Button asChild variant="outline" className="rounded-full"><Link href="/workspace/atlas">{t('Lab.try')}</Link></Button>
      </div>}

      {!selected && !filtered && scope.role==='personal' && scope.actorId===ownerId &&
        <LearningReview compact data={await learningSignals(getDatabase(),ownerId)} />}
      {setup && !selected && (
        <div className="mb-4 text-center">
          <Button asChild variant="outline">
            <Link href="/workspace/setup">{t('Setup.start')}</Link>
          </Button>
        </div>
      )}
      {scope.actorId===ownerId&&<Notices items={await sourceNotices(getDatabase(),ownerId)}/>}
      {scope.actorId===ownerId&&<Opportunities zone={prefs.timeZone} items={await opportunities(getDatabase(),ownerId)}/>}
      </AdvancedOnly>}
      <NewConversation
        setup={simple||!selected?guide:undefined}
        zone={prefs.timeZone}
        dictation={dictation}
        key={selected?.id ?? 'home'}
        initialAgentId={selected?.id}
        agents={agents.map(({ id, name, provider, model, reasoningEffort, knowledgeAccess, appearance }) => ({
          id,
          name,
          provider,
          model,
          reasoningEffort,
          knowledgeAccess,
          appearance,
        }))}
        models={models}
        allowSearch={webSearchEnabled()}
        documents={!!artifactStorageEnabled()}
      />
      {!simple && !selected && (!!items.length || filtered) && (
        <AdvancedOnly><section aria-labelledby="home-resume" className="mt-12 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="home-resume" className="font-semibold">
              {t('Workspace.resume')}
            </h2>
            <form action="/workspace" method="get" className="flex min-w-0 flex-wrap items-center gap-1.5">
              <Input
                name="q"
                type="search"
                className="h-9 w-40 grow text-sm"
                placeholder={t('Focus.resumeSearch')}
                aria-label={t('Focus.resumeSearch')}
                defaultValue={term.data}
              />
              <Input name="day" type="date" className="h-9 w-36 text-sm" aria-label={t('Focus.date')} defaultValue={day} />
              <Button size="icon" variant="ghost" aria-label={t('Knowledge.searchButton')}>
                <Search />
              </Button>
              {filtered && (
                <Button asChild size="icon" variant="ghost">
                  <Link href="/workspace" aria-label={t('Focus.clear')}>
                    <X />
                  </Link>
                </Button>
              )}
            </form>
          </div>
          {!items.length && <p className="py-6 text-sm text-muted-foreground">{t('Focus.empty')}</p>}
          <ul className="mt-3 divide-y">
            {items.map((row) => {
              const Icon = icons[row.kind];
              return (
                <li key={row.id}>
                  <Link
                    prefetch={false}
                    aria-label={row.title}
                    href={`/workspace/${row.kind}/${row.id}`}
                    className="flex items-center gap-3 rounded-lg px-2 py-3 text-sm hover:bg-sidebar"
                  >
                    <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                    <span dir="auto" className="flex-1 truncate">
                      {row.title}
                    </span>
                    <time className="text-xs text-muted-foreground">{date.format(new Date(row.at))}</time>
                  </Link>
                </li>
              );
            })}
          </ul>
          {items.length === 40 && <p className="text-sm text-muted-foreground">{t('Focus.max', { count: 40 })}</p>}
        </section></AdvancedOnly>
      )}
    </HomeSurface>
  );
}
