export {connectView,deviceCall} from "./device";
export { blueprintView } from "./blueprints";
export { modelRecords, observations } from "./cases";
export { setPolicy,projectPolicy,inspection } from "./reference-policy";
export { caseLibrary,caseHistory } from "./cases";
export { saveReview, fieldReviews } from "./field-review";
export { budgets } from './budgets';
export { orderTasks } from './order';
export * from './portal';
export { consumption } from './consumption';
export {forgetProfiles} from './navigation';
export {reviewEffect} from './mcp-effects';
export {publicClient,loginState} from './mcp-approval';
export { reviewLesson } from './learning';
import {receiptView} from './knowledge';
import { type AgentModel, type DocumentFormat, type ModelPermission, type Locale, type ProjectScope, type Provider, type TurnSnapshot } from '@overdot/core';
import type { AgentAppearance } from '@overdot/core/appearance';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { artifactRepository, attachedContext, type UploadedFile } from './artifacts';
import { createHash } from 'node:crypto';
import { acceptsImages, isStillImage, type ArtifactStore, type ApiError } from '@overdot/core';
import { lockWorkspaceManager } from './workspace-authority';
export { accountView, dotDecisions, dotThreads, personalizeDot } from './dot';

import { mayUseAttachments, realtimeModelSchema, type RealtimeModel } from '@overdot/core';
import type { Database } from './database';
import { observedSearch } from './discovery';
import { projectExists, readProjectScope, scopeColumns } from './projects';
import { voiceBusy } from './realtime';
import { agents, conversations, turns, webSearches, workspaces } from './schema';
import { admittedAgentInstructions, assignedAgentSkills } from './skills';
import { workspaceActorAllowed } from './workspace-authority';

const activeStates = ['queued', 'running'] as const;
const threadPageSize = 40;
class UploadFailure extends Error {
  constructor(readonly code:ApiError){super(code);}
}
type FirstMessage = { requestId?:string; upload?:{file:UploadedFile; store:ArtifactStore} };
type TurnWork = { withoutMemory?:boolean; attachmentIds?: string[]; documentFormat?: DocumentFormat; initiatorId?:string };

const agentModel = { provider: agents.provider, model: agents.model, reasoningEffort: agents.reasoningEffort };
const agentSummary = { id: agents.id, name: agents.name, instructions: agents.instructions, description: agents.description, appearance: agents.appearance, maxChildren: agents.maxChildren, knowledgeAccess: agents.knowledgeAccess, acceptDelegation: agents.acceptDelegation, ...agentModel };
const turnConfiguration = ({ provider, model, reasoningEffort, instructions, skills }: Pick<typeof turns.$inferSelect, 'provider' | 'model' | 'reasoningEffort' | 'instructions' | 'skills'>) => ({
  provider, model, reasoningEffort, instructions, skills,
});
const turnColumns = {
  id: turns.id,
  withoutMemory:turns.withoutMemory, documentPages:turns.documentPages, prompt: turns.prompt, stopped: turns.stopped, attachmentIds: turns.attachmentIds,
  state: turns.state,
  reply: turns.reply,
  wordCount: turns.wordCount,
  failure: turns.failure, recall:receiptView(turns.recall,'chat'), modelRequests: turns.modelRequests, usage: turns.usage,
  createdAt: turns.createdAt, finishedAt: turns.finishedAt,
  requestModel:sql<string|null>`case when ${turns.originalModel} is null and ${turns.modelRequests}>0 then ${turns.model} end`,
  voiceModel:sql<RealtimeModel|null>`${turns.model}`,
};

function snapshot(row: Omit<TurnSnapshot, 'createdAt' | 'finishedAt'> & { createdAt: Date; finishedAt: Date | null }): TurnSnapshot {
  return { ...row, voiceModel:realtimeModelSchema.safeParse(row.voiceModel).data, search: observedSearch(row.search, row.state), createdAt: row.createdAt.toISOString(), finishedAt: row.finishedAt?.toISOString() ?? null };
}

function titleFrom(prompt: string) {
  const characters = Array.from(prompt.replace(/\s+/gu, ' '));
  return characters.length <= 64 ? characters.join('') : `${characters.slice(0, 63).join('')}…`;
}

export function workspaceRepository(db: Database, ownerId: string) {
  return {
    async ensure() {
      const existing = await db.select({ id: workspaces.ownerId }).from(workspaces).where(eq(workspaces.ownerId, ownerId));
      if (existing.length) return;
      await db.transaction(async (tx) => {
        const [created] = await tx.insert(workspaces).values({ ownerId }).onConflictDoNothing().returning();
        if (created) await tx.insert(agents).values({ ownerId });
      });
    },
    async modelPreference() {
      const [row] = await db.select({ provider: workspaces.preferredProvider, model: workspaces.preferredModel, reasoningEffort: workspaces.preferredEffort })
        .from(workspaces).where(eq(workspaces.ownerId, ownerId));
      return row ?? { provider: 'deterministic' as const, model: null, reasoningEffort: null };
    },
    async saveModelPreference(choice: AgentModel) {
      await db.update(workspaces).set({ preferredProvider: choice.provider, preferredModel: choice.model ?? null, preferredEffort: choice.reasoningEffort ?? null })
        .where(eq(workspaces.ownerId, ownerId));
      return choice;
    },
    async preferredProvider() {
      const [row] = await db.select({ provider: workspaces.preferredProvider }).from(workspaces).where(eq(workspaces.ownerId, ownerId));
      return row?.provider ?? 'deterministic';
    },
    async setPreferredProvider(provider: Provider, allowedProviders: readonly Provider[]) {
      if (!allowedProviders.includes(provider)) return { error: 'providerUnavailable' } as const;
      const [row] = await db.update(workspaces).set({ preferredProvider: provider }).where(eq(workspaces.ownerId, ownerId))
        .returning({ provider: workspaces.preferredProvider });
      if (!row) throw new Error('Model preference requires an existing workspace.');
      return row;
    },
    async agentActivity() {
      return (await db.execute<{agentId:string;thread:string|null}>(sql`
        select c.agent_id as "agentId", c.id as thread from conversation c
        join conversation_turn t on t.conversation_id=c.id
        where c.owner_id=${ownerId} and t.state in ('queued','running')
        union select agent_id, null::uuid from task where owner_id=${ownerId} and state='running'
      `)).rows;
    },
    listAgents: () => db.select(agentSummary).from(agents).where(eq(agents.ownerId, ownerId)).orderBy(asc(agents.createdAt), asc(agents.id)),
    async findAgent(id: string) {
      const [agent] = await db.select({ ...agentSummary, toolLimit: agents.toolLimit, assignments: assignedAgentSkills, skillVersion: agents.skillAssignmentsVersion })
        .from(agents).where(and(eq(agents.ownerId, ownerId), eq(agents.id, id)));
      return agent;
    },
    async createAgent(values: { name: string; instructions: string; description?: string; appearance?: AgentAppearance } & AgentModel) {
      const [agent] = await db.insert(agents).values({ ownerId, ...values }).returning(agentSummary);
      if (!agent) throw new Error('Agent insertion did not return a row.');
      return agent;
    },
    async updateAgent(agentId: string, values: { name?: string; description?: string; instructions: string } & AgentModel) {
      const [agent] = await db.update(agents).set({
        ...values, model: values.model ?? null, reasoningEffort: values.reasoningEffort ?? null,
      }).where(and(eq(agents.id, agentId), eq(agents.ownerId, ownerId))).returning(agentSummary);
      return agent;
    },
    async updateAgentAppearance(agentId: string, appearance: AgentAppearance | null) {
      const [agent] = await db.update(agents).set({ appearance })
        .where(and(eq(agents.id, agentId), eq(agents.ownerId, ownerId))).returning({ appearance: agents.appearance });
      return agent;
    },
    listConversations: () => db.select({ id: conversations.id, title: conversations.title, agentId: conversations.agentId })
      .from(conversations).where(eq(conversations.ownerId, ownerId))
      .orderBy(desc(conversations.updatedAt), desc(conversations.id)).limit(24),
    async searchConversations(query:string) {
      const search=sql`websearch_to_tsquery('simple'::regconfig,${query})`;
      return await db.select({id:conversations.id,title:conversations.title,updatedAt:conversations.updatedAt}).from(conversations)
        .where(and(eq(conversations.ownerId,ownerId),sql`(to_tsvector('simple'::regconfig,${conversations.title}) @@ ${search} or exists(select 1 from conversation_turn where conversation_id=${conversations.id} and to_tsvector('simple'::regconfig,prompt || ' ' || reply) @@ ${search}))`))
        .orderBy(desc(conversations.updatedAt),desc(conversations.id)).limit(40);
    },
    async findConversation(conversationId: string) {
      const [row] = await db.select({
        id: conversations.id, title: conversations.title, agent: agentSummary,
        projectId: conversations.projectId, includeKnowledge: conversations.includeKnowledge,
      }).from(conversations).innerJoin(agents, and(eq(agents.id, conversations.agentId), eq(agents.ownerId, ownerId)))
        .where(and(eq(conversations.id, conversationId), eq(conversations.ownerId, ownerId)));
      return row && { id: row.id, title: row.title, agent: row.agent, project: readProjectScope(row) };
    },
    async createConversation(agentId: string, prompt: string, locale: Locale, permits: ModelPermission, project?: ProjectScope, searchWeb = false, work: TurnWork = {}, start: FirstMessage = {}): Promise<{id:string}|{error:ApiError}> {
      const actor=work.initiatorId ?? ownerId;
      const {upload,requestId}=start;
      let storedId:string|undefined;
      const fingerprint=requestId && createHash('sha256').update(JSON.stringify([agentId,prompt,project,searchWeb,work.attachmentIds,work.documentFormat,upload?.file.filename,...(work.withoutMemory?[true]:[])]))
        .update(upload?.file.bytes ?? '').digest('hex');
      return db.transaction(async (tx) => {
        if(!await workspaceActorAllowed(tx,ownerId,work.initiatorId)) return {error:'forbidden'} as const;
        if(upload && (!requestId || project || searchWeb || work.attachmentIds?.length || !await lockWorkspaceManager(tx,ownerId,actor))) return {error:'forbidden'} as const;
        if(requestId){
          await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${requestId}, 5))`);
          const {rows:[prior]}=await tx.execute<{id:string;fingerprint:string}>(sql`select conversation_id as id,fingerprint from conversation_start
            where owner_id=${ownerId} and actor_id=${actor} and request_id=${requestId}`);
          if(prior){
            if(prior.fingerprint!==fingerprint)return {error:'idempotencyConflict'} as const;
            return {id:prior.id};
          }
        }
        const [agent] = await tx.select({ ...agentSummary, ...admittedAgentInstructions }).from(agents).where(and(eq(agents.id, agentId), eq(agents.ownerId, ownerId)));
        if (!agent || (project && !await projectExists(tx, ownerId, project.projectId))) return { error: 'notFound' } as const;
        if (!permits(agent)) return { error: 'providerUnavailable' } as const;
        if (project?.includeKnowledge && (agent.provider === 'deterministic' || !agent.knowledgeAccess)) return { error: 'invalid' } as const;
        if (work.attachmentIds?.length && (searchWeb || !mayUseAttachments(agent,await attachedContext(tx, ownerId, project ?? {}, work.attachmentIds),work.attachmentIds.length))) return { error: 'invalid' } as const;
        const [row] = await tx.insert(conversations).values({ ownerId, agentId, title: titleFrom(prompt), ...scopeColumns(project) }).returning({ id: conversations.id });
        if (!row) throw new Error('Conversation insertion did not return a row.');
        let attachmentIds=work.attachmentIds;
        if(upload){
          if(isStillImage(upload.file.format) && !acceptsImages(agent)) throw new UploadFailure('providerUnavailable');
          const file=await artifactRepository(tx,ownerId,upload.store).create({origin:'upload',uploaderId:actor,conversationId:row.id},upload.file);
          if(typeof file==='string') throw new UploadFailure(file);
          storedId=file.id;
          attachmentIds=[file.id];
        }
        await tx.insert(turns).values({ conversationId: row.id, prompt, locale, searchWeb, ...work, attachmentIds, ...turnConfiguration(agent) });
        if(requestId) await tx.execute(sql`insert into conversation_start(owner_id,actor_id,request_id,fingerprint,conversation_id)
          values(${ownerId},${actor},${requestId},${fingerprint},${row.id})`);
        return row;
      }).catch(async(error:unknown)=>{
        if(storedId&&upload){
          const id=storedId;
          await db.execute(sql`select id from artifact where owner_id=${ownerId} and id=${id}`).then(async result=>{
            if(result.rowCount===0)await upload.store.remove(id,ownerId);
          }).catch(()=>undefined);
        }
        if(error instanceof UploadFailure) return {error:error.code} as const;
        throw error;
      });
    },
    async history(conversationId: string, before?: string) {
      const preceding = before ? sql`(${turns.createdAt}, ${turns.id}) < (
        select created_at, id from conversation_turn where conversation_id = ${conversationId} and id = ${before}
      )` : undefined;
      const rows = await db.select({ ...turnColumns, search: webSearches.evidence }).from(turns).innerJoin(conversations, eq(conversations.id, turns.conversationId))
        .leftJoin(webSearches, and(eq(webSearches.turnId, turns.id), eq(webSearches.ownerId, ownerId)))
        .where(and(eq(conversations.ownerId, ownerId), eq(turns.conversationId, conversationId), preceding))
        .orderBy(desc(turns.createdAt), desc(turns.id)).limit(threadPageSize + 1);
      const page = rows.slice(0, threadPageSize).reverse();
      return { turns: page.map(snapshot), olderThan: rows.length > threadPageSize ? page[0]?.id : undefined };
    },
    async findTurn(conversationId: string, turnId: string) {
      const [row] = await db.select({ ...turnColumns, search: webSearches.evidence }).from(turns).innerJoin(conversations, eq(conversations.id, turns.conversationId))
        .leftJoin(webSearches, and(eq(webSearches.turnId, turns.id), eq(webSearches.ownerId, ownerId)))
        .where(and(eq(conversations.ownerId, ownerId), eq(turns.conversationId, conversationId), eq(turns.id, turnId)));
      return row && snapshot(row);
    },
    async stopTurn(conversationId: string, turnId: string) {
      const [thread] = await db.select({ id: conversations.id }).from(conversations).where(and(eq(conversations.id, conversationId), eq(conversations.ownerId, ownerId)));
      if (!thread) return undefined;
      await db.update(turns).set({ state: 'failed', stopped: true, failure: 'interrupted', leaseUntil: null,
        startedAt: sql`coalesce(${turns.startedAt}, statement_timestamp())`, finishedAt: sql`clock_timestamp()`,
      }).where(and(eq(turns.id, turnId), eq(turns.conversationId, conversationId), inArray(turns.state, activeStates)));
      const [row] = await db.select({ ...turnColumns, search: webSearches.evidence }).from(turns).leftJoin(webSearches, and(eq(webSearches.turnId, turns.id), eq(webSearches.ownerId, ownerId))).where(and(eq(turns.id, turnId), eq(turns.conversationId, conversationId)));
      return row && snapshot(row);
    },
    async enqueue(conversationId: string, values: { id: string; prompt: string; locale: Locale; searchWeb?: boolean } & TurnWork, permits: ModelPermission) {
      return db.transaction(async (tx) => {
        if(!await workspaceActorAllowed(tx,ownerId,values.initiatorId)) return {error:'forbidden'} as const;
        const [thread] = await tx.select({ ...agentModel, ...admittedAgentInstructions, projectId: conversations.projectId }).from(conversations)
          .innerJoin(agents, and(eq(agents.id, conversations.agentId), eq(agents.ownerId, ownerId)))
          .where(and(eq(conversations.id, conversationId), eq(conversations.ownerId, ownerId)))
          .for('update', { of: conversations });
        if (!thread) return { error: 'notFound' } as const;
        const [existing] = await tx.select({ ...turnColumns, searchWeb: turns.searchWeb, documentFormat: turns.documentFormat, search: webSearches.evidence }).from(turns)
          .leftJoin(webSearches, and(eq(webSearches.turnId, turns.id), eq(webSearches.ownerId, ownerId))).where(and(eq(turns.id, values.id), eq(turns.conversationId, conversationId)));
        if (existing) {
          const { searchWeb, documentFormat, ...prior } = existing;
          return prior.withoutMemory === !!values.withoutMemory && prior.prompt === values.prompt && searchWeb === !!values.searchWeb && documentFormat === (values.documentFormat ?? null) && JSON.stringify(prior.attachmentIds) === JSON.stringify(values.attachmentIds ?? [])
            ? { turn: snapshot(prior) } : { error: 'busy' } as const;
        }
        if (values.attachmentIds?.length && (values.searchWeb || !mayUseAttachments(thread,await attachedContext(tx, ownerId, { conversationId, projectId: thread.projectId }, values.attachmentIds),values.attachmentIds.length))) return { error: 'invalid' } as const;
        if (!permits(thread)) return { error: 'providerUnavailable' } as const;
        const {rows:[voice]}=await tx.execute<{active:boolean}>(sql`select ${voiceBusy(conversationId)} as active`);
        if(voice?.active)return {error:'busy'} as const;
        const [active] = await tx.select({ id: turns.id }).from(turns)
          .where(and(eq(turns.conversationId, conversationId), inArray(turns.state, activeStates)));
        if (active) return { error: 'busy' } as const;
        const [row] = await tx.insert(turns).values({ ...values, conversationId, ...turnConfiguration(thread) }).onConflictDoNothing().returning(turnColumns);
        if (!row) return { error: 'busy' } as const;
        await tx.update(conversations).set({ updatedAt: sql`now()` }).where(eq(conversations.id, conversationId));
        return { turn: snapshot(row) };
      });
    },
  };
}

export { codingRepository } from './coding';
export { githubAdmin } from './github-onboarding';
export { githubRepository } from './github-repositories';
export { publicationRepository } from './github-publications';
export { automationRepository } from './automation';
export { collaborationRepository } from './agent-collaboration';
export { noticeRepository,currentServiceObservations } from './operations';
export { mediaRequests } from './media';
export { artifactRepository } from './artifacts';
export { localArtifactStore } from './artifact-store';
export { previewResearchKnowledge,saveResearchKnowledge } from './discovery';
export { taskReportRepository } from './task-reports';
export { reportMedia } from './report-content';
export { effectiveAccountModels, effectiveOpenAIModels, modelControl } from './model-control';
export { knowledgeRepository } from './knowledge';
export { projectAccess } from './project-access';
export { projectRepository } from './projects';
export { organizationAccess, organizationRepository } from './organizations';
export { capabilities, workspaceUsage } from './service-policy';
export { billingRepository, platformRepository, platformRole } from './platform';
export { monitor } from './monitor';
export { atlasView } from './atlas';
export { learningSignals } from './signals';
export {startFlow,flowView,advanceFlow,decisionView,agentVersions,evaluations} from './flows';
export { taskRepository } from './tasks';
export { skillRepository } from './skills';
export { integrationRepository, toolWorkRepository } from './tool-work';

export { studioRepository } from './studio';
export { marketplace, catalog } from './marketplace';

export { connectorRepository } from './studio-connectors';
export {studioTools,panelReaders,sharedPanels,sourceNotices,toolView,acceptHook,apiBundles,workflowSettings,opportunities} from './studio-tools';
export { practiceView, practice } from './practice';
export { liveBrowser } from './live';
export { contextMap, type ContextGraph, type ContextNode, type MapFocus, type MapRelation } from './context-map';

export async function outstandingWork(db:Database,owner:string) {
  const {rows:[row]}=await db.execute<{count:number}>(sql`select (
    (select count(*) from task where owner_id=${owner} and finished_at is null)+
    (select count(*) from conversation_turn ct join conversation c on c.id=ct.conversation_id where c.owner_id=${owner} and ct.state in ('queued','running'))+
    (select count(*) from work_chain where owner_id=${owner} and status='waiting')+
    (select count(*) from parallel_work g where owner_id=${owner} and review is null and cardinality(g.tasks)=
      (select count(*) from task t where t.owner_id=g.owner_id and t.id=any(g.tasks) and t.state='completed'))
  )::int as count`);
  return row!.count;
}

export async function parallelWork(db:Database,owner:string,after?:string){
  const {rows:groups}=await db.execute<import('@overdot/core').ParallelPanel['groups'][number]>(sql`
    with recent as (select * from parallel_work where owner_id=${owner}
      ${after?sql`and (created_at,id)<(select created_at,id from parallel_work where id=${after} and owner_id=${owner})`:sql``}
      order by created_at desc,id desc limit 21)
    select g.id,g.objective,g.review,g.incomplete,
      jsonb_agg(jsonb_build_object('id',t.id,'name',t.agent_name,'state',t.state,'role',substr(t.objective,length(g.objective)+3),
        'result',case when t.state='completed' then left(a.reply,600) end) order by b.n) items
    from recent g cross join lateral unnest(g.tasks) with ordinality b(id,n)
    join task t on t.owner_id=g.owner_id and t.id=b.id left join task_attempt a on a.task_id=t.id and a.number=t.attempt_count
    group by g.id,g.objective,g.review,g.incomplete,g.created_at,g.tasks having count(*)=cardinality(g.tasks) order by g.created_at desc,g.id desc`);
  return {groups:groups.slice(0,20),more:groups.length>20};
}

export { dictationAvailable, queueDictation, readDictation } from './dictation';
export { policies } from './governance';
export {apps,externalCall,v1,streamStatus,platformActivity} from './external';
