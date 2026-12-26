import {ModelAdvice} from '@/components/model-advice';
import {observations} from '@overdot/db/workspace';
import {CaseLibrary} from '@/components/case-library';
import {caseLibrary} from '@overdot/db/workspace';
import { LearningReview } from '@/components/learning-review';
import { learningSignals } from '@overdot/db/workspace';
import { Computer } from '@/components/computer';
import { mayManage } from '@overdot/core';
import { navigationAllowed } from '@overdot/core/config';
import { WorkflowControls, Trials, MemoryTools } from '@/components/studio-tools';
import { EvaluationPanel } from '@/components/evaluations';
import { evaluations, workflowSettings, toolView, practiceView, projectRepository } from '@overdot/db/workspace';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { getDatabase, requireWorkspace } from '@/server/context';
import { Practice } from '@/components/practice';
import { LiveBrowser } from '@/components/live-browser';

export default async function PracticePage() {
  const { ownerId, repository, models, scope } = await requireWorkspace();
  if (!mayManage(scope)) notFound();
  const db = getDatabase();
  const [data, agents, { projects }, t, tools, results] = await Promise.all([
    practiceView(db, ownerId),
    repository.listAgents(),
    projectRepository(db, ownerId).list(),
    getTranslations(),
    toolView(db, ownerId),
    scope.actorId===ownerId?evaluations(db,ownerId):[],
  ]);
  const groups = {
    agents: agents.map((a) => ({ id: a.id, name: a.name ?? t('Agents.defaultName') })),
    projects: projects.map(({ id, name }) => ({ id, name })),
  };
  const personal = scope.actorId === ownerId;
  const library = personal ? await caseLibrary(db,ownerId) : undefined;
  const origins =
    personal && navigationAllowed() && process.env.OVERDOT_CONTROL_KEY
      ? process.env.OVERDOT_NAVIGATION_ORIGINS?.split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;
  return (
    <div className="mx-auto grid min-w-0 max-w-5xl gap-6 px-4 py-8 sm:px-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{t('Workspace.practice')}</h1>
        <div className="flex gap-4 text-sm underline">
          <Link href="/workspace/agents">{t('Learn.assign')}</Link>
          <Link href="/workspace/integrations">{t('Workspace.integrations')}</Link>
        </div>
      </header>
      {personal && <LearningReview data={await learningSignals(db,ownerId,results)} />}
      {library && <CaseLibrary data={library} {...groups} skills={data.skills.map(s=>({id:s.skillId,name:s.name}))} />}
      {library && <ModelAdvice records={observations(library.history)}/>}
      {personal && <EvaluationPanel agents={groups.agents} results={results} />}
      {personal && process.env.OVERDOT_COMPUTER_SOCKET && <Computer agent={agents[0]?.id ?? ''} />}
      <WorkflowControls
        settings={await workflowSettings(db, ownerId)}
        agents={agents.map(({ id, name, model, provider, reasoningEffort }) => ({
          id,
          name,
          model,
          provider,
          reasoningEffort,
        }))}
        personal={personal}
        models={models}
      />
      <MemoryTools agents={groups.agents} data={data} projects={groups.projects} personal={personal} />
      <Trials
        maintenance={tools.maintenance}
        agents={groups.agents}
        skills={data.skills}
        trials={tools.trials}
      />
      {origins?.length ? (
        <LiveBrowser {...groups} origins={origins} logins={process.env.OVERDOT_LOGIN_URLS?.split(',') ?? []} />
      ) : null}
      <Practice data={data} {...groups} personal={personal} />
    </div>
  );
}
