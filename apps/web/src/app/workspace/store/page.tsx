import {Blueprints} from '@/components/blueprints';
import {blueprintView} from '@overdot/db/workspace';
import { mayManage, type Recipe } from '@overdot/core';
import {
  marketplace,
  connectorRepository,
  integrationRepository,
  skillRepository,
  studioRepository,
} from '@overdot/db/workspace';
import { getTranslations } from 'next-intl/server';
import { Storefront } from '@/components/storefront';
import { getPreferences } from '@/i18n/request';
import { getDatabase, requireWorkspace } from '@/server/context';

export default async function StorePage({ searchParams }: { searchParams: Promise<{ listing?: string; blueprint?:string; template?:string }> }) {
  const [{ ownerId, repository, scope }, { locale }, t] = await Promise.all([
    requireWorkspace(),
    getPreferences(),
    getTranslations(),
  ]);
  const db = getDatabase(),
    manage = mayManage(scope);
  const store = marketplace(db, ownerId, scope.actorId);
  const [releases, submissions, reviewer, { listing,blueprint,template }] = await Promise.all([
    studioRepository(db, ownerId).library(locale),
    manage ? store.submissions() : [],
    store.canReview(),
    searchParams,
  ]);
  const sources: Recipe[] = [];
  let templates=null;
  if (manage) {
    const [agents, skills, local, remote] = await Promise.all([
      repository.listAgents(),
      skillRepository(db, ownerId).list(),
      integrationRepository(db, ownerId).inventory(),
      connectorRepository(db, ownerId).list(),
    ]);
    templates=<Blueprints team={!!scope.organizationId} initial={template} source={blueprint} data={await blueprintView(db,ownerId)} agents={agents.map(a=>({id:a.id,name:a.name??t('Agents.defaultName')}))} skills={skills.map(s=>({id:s.skillId,name:s.name,version:s.revision}))}/>;
    for (const { name, description, instructions, appearance } of agents)
      sources.push({ kind: 'agent', name: name ?? t('Agents.defaultName'), description, instructions, appearance });
    for (const { name, instructions } of skills) sources.push({ kind: 'skill', name, instructions });
    for (const { name } of local.connections) sources.push({ kind: 'local', name });
    for (const { name, profile, latitude, longitude } of remote.filter((c) => !c.manual))
      sources.push({ kind: 'mcp', name, profile, latitude, longitude });
  }
  return (
    <>{templates}<Storefront
      selected={listing}
      reviewer={reviewer}
      submissions={submissions}
      releases={releases}
      manage={manage}
      sources={sources}
      workspace={scope.name ?? t('Organizations.personal')}
    /></>
  );
}
