import { deploymentPolicy } from '@overdot/core/config';
import { ProfileHistory } from '@/components/evaluations';
import { agentVersions, projectAccess, connectorRepository } from '@overdot/db/workspace';
import { connectionOffersTool, idSchema, mayManage, modelProvider, permitsModel } from '@overdot/core';
import { collaborationRepository, integrationRepository, skillRepository } from '@overdot/db/workspace';
import { ArrowLeft, MessageSquare, Network } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { AgentAppearancePanel } from '@/components/agent-appearance-panel';
import { AgentAvatar } from '@/components/agent-avatar';
import { AgentEditorTabs } from '@/components/agent-editor-tabs';
import { AgentForm } from '@/components/agent-form';
import { AgentSkills } from '@/components/agent-skills';
import { AgentTools } from '@/components/agent-tools';
import { CollaborationForm } from '@/components/collaboration-form';
import { Button } from '@/components/ui/button';
import { getDatabase, requireWorkspace } from '@/server/context';

export default async function AgentDetailPage({ params }: { params: Promise<{ agentId: string }> }) {
  const { scope, ownerId, repository, models } = await requireWorkspace();
  const parsed = idSchema.safeParse((await params).agentId);
  if (!parsed.success) notFound();
  const agent = await repository.findAgent(parsed.data);
  if (!agent) notFound();
  const db = getDatabase(), manage = mayManage(scope);
  const [inventory, library, collaborators, collaboration, t, modelText, workspace] = await Promise.all([
    integrationRepository(db, ownerId).inventory(agent.id),
    manage ? skillRepository(db, ownerId).list() : [],
    manage ? repository.listAgents() : [],
    manage ? collaborationRepository(db, ownerId).get(agent.id) : undefined,
    getTranslations('Agents'), getTranslations('Models'), getTranslations('Workspace'),
  ]);
  const { id, name, description, instructions, provider, model, reasoningEffort, assignments, skillVersion } = agent;
  const versions = manage && scope.actorId===ownerId ? await agentVersions(db,ownerId,id) : [];
  const evaluate = await getTranslations('Evaluate');
  const remote=(await connectorRepository(db,ownerId).list()).filter(conn=>conn.agentId===id&&conn.enabled);
  const github = await getTranslations('GitAccess');
  const projects = deploymentPolicy().localCoding ? await projectAccess(db,ownerId).forAgent(id) : [];
  const displayName = name ?? t('defaultName');
  const permitted = permitsModel(agent, models);
  const effectiveEffort = reasoningEffort ?? models.find((entry) => modelProvider(entry) === provider && entry.id === model)?.defaultEffort;
  const connections = new Map(inventory.connections.map((connection) => [connection.id, connection]));
  const activeGrants = inventory.grants.filter(({ connectionId, tool }) => {
    const connection = connections.get(connectionId);
    return connection && connectionOffersTool(connection, tool);
  }).length;

  return <div className="mx-auto w-full max-w-[1320px] min-w-0 px-4 pt-5 pb-6 sm:px-8 sm:pt-7">
    <header className="mb-5 grid min-w-0 gap-3 sm:mb-6">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 items-center gap-3">
          <AgentAvatar agentId={id} appearance={agent.appearance} className="size-15 shrink-0" />
          <div className="min-w-0">
            <h1 dir="auto" className="text-[clamp(1.625rem,3vw,2.125rem)] leading-tight font-semibold tracking-[-0.045em] [overflow-wrap:anywhere]">{displayName}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{t(manage ? 'edit' : 'view')}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm" variant="ghost"><Link href="/workspace/agents"><ArrowLeft aria-hidden="true" />{t('back')}</Link></Button>
          <Button asChild size="sm" variant="outline"><Link prefetch={false} href={`/workspace/map?agent=${id}`}><Network aria-hidden="true" />{workspace('map')}</Link></Button>
          {permitted && <Button asChild size="sm" variant="outline"><Link href={`/workspace?agent=${id}`}><MessageSquare aria-hidden="true" />{t('chat')}</Link></Button>}
        </div>
      </div>
      <ul className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-muted-foreground [&>li]:rounded-lg [&>li]:bg-sidebar [&>li]:px-2.5 [&>li]:py-1.5">
        <li className="max-w-full [overflow-wrap:anywhere]">{t('effectiveModel', { model: model ? `${t(provider)} · ${model}` : t(provider) })}</li>
        {effectiveEffort && <li>{modelText('reasoning')} · {modelText(`effort.${effectiveEffort}`)}</li>}
        {!permitted && <li>{t('modelUnavailable')}</li>}
        <li>{t('enabledSkills', { count: assignments.filter(({ enabled }) => enabled).length })}</li>
        <li>{t('toolGrants', { available: activeGrants+remote.filter(x=>x.state==='ready').length, count: inventory.grants.length+remote.length })}</li>
      </ul>
      {!manage && <p className="text-sm text-muted-foreground">{t('readOnly')}</p>}
    </header>
    <AgentEditorTabs key={id} label={t('sectionLabel')} sections={[
      { id: 'instructions', label: t('sections.instructions'), content: manage
        ? <AgentForm agent={{ id, name, description, provider, model, reasoningEffort, instructions }} models={models} />
        : <section className="grid min-w-0 gap-3 rounded-2xl border bg-card p-4 sm:p-7">
          <h2 className="text-xl font-semibold tracking-tight">{t('sections.instructions')}</h2>
          {description && <p dir="auto" className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{description}</p>}
          <p dir="auto" className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{instructions || t('noInstructions')}</p>
        </section> },
      { id: 'appearance', label: t('sections.appearance'), content: <div className="min-w-0 rounded-2xl border bg-card p-4 sm:p-7">
        <AgentAppearancePanel agentId={id} initial={agent.appearance} editable={manage} />
      </div> },
      { id: 'skills', label: t('sections.skills'), content: <AgentSkills id={id} assignments={assignments} version={skillVersion} library={library} manage={manage} /> },
      ...(collaboration ? [{ id: 'team' as const, label: t('sections.team'), content: <CollaborationForm id={id} initial={collaboration} agents={collaborators.filter((other) => other.id !== id).map((other) => ({
          id: other.id, name: other.name, accepted: other.acceptDelegation && permitsModel(other, models) && (provider !== 'deterministic' || other.provider === 'deterministic'),
        }))} /> }] : []),
      { id: 'tools', label: t('sections.tools'), content: <>{projects.map(project=><Link className="mb-3 block rounded-xl border p-3 text-sm hover:bg-sidebar" key={project.id} href={`/workspace/projects/${project.id}#github`}>{github('heading')} · {project.name}</Link>)}{remote.map(conn=><Link className="mb-3 block rounded-xl border p-3 text-sm hover:bg-sidebar" key={conn.id} href={`/workspace/integrations?agent=${id}#remote-${conn.id}`}>{conn.name} · {conn.profile} ↗</Link>)}<AgentTools agentId={id} inventory={inventory} provider={provider} permitted={permitted} toolLimit={agent.toolLimit} acceptsDelegation={agent.acceptDelegation} manage={manage} /></> },
      ...(versions.length ? [{id:'history' as const,label:evaluate('history'),content:<ProfileHistory id={id} versions={versions} />}] : []),
    ]} />
  </div>;
}
