import { captureRule } from './practice';
import { executionLimits, permitsModel, usageSchema, type CatalogModel, type ModelUsage, type TaskFailure } from '@overdot/core';
import { and, desc, eq, sql } from 'drizzle-orm';
import { attachedContext, documentReceipts } from './artifacts';
import { mayUseAttachments } from '@overdot/core';
import { agentAllowsKnowledge } from './agent-collaboration';
import type { Database } from './database';
import { recallReceipt, referencesForRun, type ProjectReferenceScope } from './knowledge';
import { effectiveAccountModels } from './model-control';
import { conversations, turns } from './schema';
import { workspaceActorAllowed } from './workspace-authority';
import { reserveRequest } from './budgets';

const liveClaim = (id: string) => and(eq(turns.id, id), eq(turns.state, 'running'), sql`${turns.leaseUntil} > clock_timestamp()`);

const currentActor=sql`(${turns.initiatorId} is null or exists(select 1 from conversation c where c.id=${turns.conversationId} and workspace_actor_permits(c.owner_id,${turns.initiatorId})))`;

export function turnQueue(db: Database) {
  return {
    async claim(leaseMs: number, onlyConversationId?:string) {
      return db.transaction(async (tx) => {
        const candidate = tx.select({ id: turns.id }).from(turns).where(and(eq(turns.state, 'queued'),onlyConversationId?eq(turns.conversationId,onlyConversationId):undefined))
          .orderBy(turns.createdAt, turns.id).limit(1).for('update', { skipLocked: true });
        const [turn] = await tx.update(turns).set({
          state: 'running',
          startedAt: sql`statement_timestamp()`,
          leaseUntil: sql`statement_timestamp() + (${leaseMs} * interval '1 millisecond')`,
        }).where(eq(turns.id, candidate)).returning({
          id: turns.id, withoutMemory:turns.withoutMemory, initiatorId:turns.initiatorId, conversationId: turns.conversationId, prompt: turns.prompt, locale: turns.locale,
          secondaryProvider:turns.secondaryProvider,secondaryModel:turns.secondaryModel,provider: turns.provider, model: turns.model, reasoningEffort: turns.reasoningEffort, instructions: turns.instructions, skills: turns.skills, searchWeb: turns.searchWeb, attachmentIds: turns.attachmentIds, documentFormat: turns.documentFormat,
        });
        if (!turn) return undefined;
        const [scope] = await tx.select({ createdAt: conversations.createdAt, agentId: conversations.agentId, ownerId: conversations.ownerId, projectId: conversations.projectId, includeKnowledge: conversations.includeKnowledge })
          .from(conversations).where(eq(conversations.id, turn.conversationId));
        if (!scope) throw new Error('Claimed turn has no conversation.');
        if(!await workspaceActorAllowed(tx,scope.ownerId,turn.initiatorId)) {
          await tx.update(turns).set({state:'failed',failure:'interrupted',leaseUntil:null,finishedAt:sql`clock_timestamp()`}).where(eq(turns.id,turn.id));
          return undefined;
        }
        const history = turn.withoutMemory ? [] : await tx.select({ prompt: turns.prompt, reply: turns.reply }).from(turns)
          .where(and(eq(turns.conversationId, turn.conversationId), eq(turns.provider, turn.provider), eq(turns.state, 'completed'),eq(turns.withoutMemory,false),sql`${turns.voiceSessionId} is null and (${turns.model} is null or ${turns.model} not in ('gpt-realtime-2.1-mini','gpt-realtime-2.1'))`))
          .orderBy(desc(turns.createdAt), desc(turns.id)).limit(6);
        return { ...turn, ...scope, includeKnowledge: !turn.withoutMemory && scope.includeKnowledge, history: history.reverse() };
      });
    },
    async attachments(turn: { id:string; ownerId: string; projectId: string | null; conversationId: string; attachmentIds: string[]; prompt?:string }) {
      const files=await attachedContext(db, turn.ownerId, turn, turn.attachmentIds,turn.prompt);
      const documentPages = documentReceipts(files);
      if(documentPages.length) await db.update(turns).set({documentPages})
        .where(and(liveClaim(turn.id),currentActor,eq(turns.conversationId,turn.conversationId)));
      return files;
    },
    async isRunning(id: string) {
      const [row] = await db.select({ id: turns.id }).from(turns).where(and(liveClaim(id),currentActor));
      return !!row;
    },
    references: async (scope: ProjectReferenceScope & {id?:string}) => scope.agentId && !await agentAllowsKnowledge(db, scope.ownerId, scope.agentId) ? [] : referencesForRun(db, scope,false,async summary=>{
      if(scope.id)await db.update(turns).set({selection:summary}).where(and(liveClaim(scope.id),currentActor));
    }),
    async switchModel(id:string,owner:string,model:string){
      const changed=await db.update(turns).set({model,originalProvider:sql`provider`,provider:sql`coalesce(secondary_provider,provider)`,secondaryProvider:null,reasoningEffort:sql`case when secondary_provider is null then reasoning_effort end`,originalModel:sql`model`,secondaryModel:null}).where(and(liveClaim(id),currentActor,eq(turns.secondaryModel,model),sql`${turns.modelRequests}<=1 and exists(select from conversation c join agent_fallback f on f.owner_id=c.owner_id and f.agent_id=c.agent_id where c.owner_id=${owner} and c.id=${turns.conversationId} and f.primary_model=${turns.model} and f.secondary=${model} and f.secondary_provider is not distinct from ${turns.secondaryProvider})`)).returning({id:turns.id});
      return !!changed.length;
    },
    async reserveModelRequest(claim: { id: string; ownerId: string }, fallback: readonly CatalogModel[], references: import('@overdot/core').KnowledgeReference[]=[]) {
      return db.transaction(async (tx) => {
        const [turn] = await tx.select({ createdAt:conversations.createdAt,withoutMemory:turns.withoutMemory,includeKnowledge:conversations.includeKnowledge,agentId:conversations.agentId,provider: turns.provider, model: turns.model, reasoningEffort: turns.reasoningEffort, ownerId: conversations.ownerId, modelRequests:turns.modelRequests,attachmentIds:turns.attachmentIds,conversationId:turns.conversationId,projectId:conversations.projectId }).from(turns)
          .innerJoin(conversations, eq(conversations.id, turns.conversationId)).where(and(liveClaim(claim.id),currentActor)).for('update', { of: turns });
        if (!turn || turn.ownerId !== claim.ownerId || turn.provider === 'deterministic' || !permitsModel(turn, await effectiveAccountModels(tx, turn.ownerId, fallback))) return false;
        if(turn.attachmentIds.length&&!mayUseAttachments(turn,await attachedContext(tx,turn.ownerId,turn,turn.attachmentIds),turn.attachmentIds.length)) return false;
        if(turn.withoutMemory && references.length) return false;
        const recall=await recallReceipt(tx,turn,references);
        if(recall===false)return false;
        if(turn.modelRequests>=executionLimits.requestsPerPhase || !await reserveRequest(tx,turn,`turn:${claim.id}:request:${turn.modelRequests+1}`)) return false;
        await tx.update(turns).set({ recall,modelRequests: turn.modelRequests+1 }).where(eq(turns.id,claim.id));
        return true;
      });
    },
    async observeUsage(id: string, value: ModelUsage) {
      const checked = usageSchema.safeParse(value);
      if (checked.success) await db.update(turns).set({ usage: checked.data }).where(and(eq(turns.id, id), sql`${turns.modelRequests} > 0 and ${turns.usage} is null`));
    },
    async saveProgress(id: string, values: { reply: string; wordCount: number | null }) {
      const [row] = await db.update(turns).set(values).where(and(liveClaim(id),currentActor)).returning({ id: turns.id });
      return Boolean(row);
    },
    async finish(id: string, state: 'completed' | 'failed', failure?: TaskFailure) {
      return db.transaction(async tx=>{
      const [row] = await tx.update(turns).set({ state, failure: state === 'failed' ? failure : null, leaseUntil: null, finishedAt: sql`clock_timestamp()` })
        .where(and(liveClaim(id),state==='completed'?currentActor:undefined)).returning({ id: turns.id });
      if(row&&state==='completed')await captureRule(tx,id,'turn');
      return Boolean(row);
      });
    },
    async expire() {
      const rows = await db.update(turns).set({ state: 'failed', leaseUntil: null, finishedAt: sql`clock_timestamp()` })
        .where(and(eq(turns.state, 'running'), sql`${turns.leaseUntil} <= clock_timestamp()`))
        .returning({ id: turns.id });
      return rows.length;
    },
  };
}

export type TurnQueue = ReturnType<typeof turnQueue>;
export type ClaimedTurn = NonNullable<Awaited<ReturnType<TurnQueue['claim']>>>;

export { eligibleCodingProbe, protectGitHubRevision, scopedRepositoryContext, registerCodingRepository, revokeCodingRepository } from './coding';
export {evaluateTrial} from './studio-tools';
export {indexMemory} from './vector-index';
export {reviewMemory} from './consolidation';
export { automationScheduler,deliverEvent } from './automation';
export { taskQueue, type ClaimedTask, type TaskQueue } from './task-queue';
export { artifactRepository, collectArtifacts, type DocumentSubject } from './artifacts';
export { localArtifactStore } from './artifact-store';
export { mediaQueue, type MediaJob, type MediaQueue } from './media';
export { realtimeRepository, type RealtimeClaim, type RealtimeRepository } from './realtime';
export { sampleWorker, publishServiceObservations } from './operations';
export { observeInstallationWorker } from './platform';
export { discoveryQueue, type DiscoveryQueue, type DiscoverySubject } from './discovery';
export { integrationDiscovery } from './tool-work';
export { githubAdmin } from './github-onboarding';
export { governanceBinding, registrationJobs, registerGitHubConnection } from './github-repositories';
export { publicationQueue } from './github-publications';
export {liveQueue} from './live';
export {profileQueue} from './navigation';
export {effectQueue} from './mcp-effects';
export { connectorQueue } from './studio-connectors';
export type { LiveClaim } from './live';

export { publishDictation, processDictation } from './dictation';
