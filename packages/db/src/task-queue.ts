import { repeatedFailure } from '@overdot/core';
import { taskLimits,taskRequestAllowed } from './governance';
import { candidateFingerprint, fingerprint, sha256 } from '@overdot/core/digest';
import { protectedPath } from '@overdot/core/trust';
import { type ControlledTool, type Delegation, type ModelUsage, type OpenAIModel, type TaskCapacity, type TaskFailure, type ToolArguments, type ToolOutput, type SourceContent, type ResearchSource, sourceContent, permitsModel, defaultTaskCapacity, executionLimits, maxTaskAttempts, toolArgumentsSchema, toolOutputSchema, usageSchema } from '@overdot/core';
import { candidateFileSchema, codingEvidenceSchema, codingResultSchema, type CodingActivity, type CodingEvidence, type CodingResult } from '@overdot/core/coding';
import { and, eq, inArray, sql } from 'drizzle-orm';
import {profileQueue} from './navigation';
import { suggestCompleted } from './learning';
import { agentAllowsKnowledge, availableCollaborators, childScope } from './agent-collaboration';
import { attachedContext, documentReceipts } from './artifacts';
import { mayUseAttachments } from '@overdot/core';
import { pinnedCodingAllowed } from './coding';
import { canUseCodingGateway, reserveCoding, settleCodingRequest } from './coding-dispatch';
import type { Database } from './database';
import { advanceTrees, childrenOf, delegateLocked, delegatedResults, parkForChildren, priorWork } from './delegation';
import { captureRule } from './practice';
import { recallReceipt, referencesForRun, type ProjectReferenceScope } from './knowledge';
import { effectiveAccountModels } from './model-control';
import { researchSnapshots } from './research';
import { codingRepositories, codingRequests, taskAttempts, tasks, toolWork } from './schema';
import { allowsScopedTool, authorizedTool, expireApprovals, fingerprintFor } from './tool-work';
import { nextAdmittedTask } from './task-capacity';
import { workspaceActorAllowed } from './workspace-authority';
import { reserveRequest } from './budgets';
import { admitService } from './service-policy';
import { attemptIdentity, cancelTree, changeTask, consumeTool, recordTaskEvent, wallTime, type TaskRow, type TaskTransaction } from './task-storage';

export type TaskClaim = { id: string; number: number };
type Progress = { trialCalls?: string[]; suggestion?:import('@overdot/core').Suggestion;reply: string; wordCount: number | null; catalogResult?: ToolOutput; codingActivity?: CodingActivity[]; codingResult?: CodingResult; codingEvidence?: CodingEvidence; codingChanges?: { path: string; text: string | null }[] };
type ToolCheckpoint = { fingerprint: string; result: ToolOutput };
const inFlight = ['running', 'cancel_requested'] as const;
const future = (milliseconds: number) => sql`${wallTime} + (${milliseconds} * interval '1 millisecond')`;

async function lockLease(tx: TaskTransaction, claim: TaskClaim) {
  const locked = tx.select().from(tasks)
    .where(and(eq(tasks.id, claim.id), eq(tasks.attemptCount, claim.number), inArray(tasks.state, inFlight)))
    .limit(1).for('update').as('locked');
  const [task] = await tx.select().from(locked).where(sql`${locked.leaseUntil} > ${wallTime}`);
  return task;
}

function permitsRetry(task: TaskRow, dispatched: boolean, failure: TaskFailure) {
  if (task.attemptCount >= maxTaskAttempts) return false;
  if (dispatched && (task.provider !== 'deterministic' || task.codingRepositoryId || task.researchUrls.length ||
      task.searchWeb || task.documentFormat || task.connectorPin || task.catalogConnection || task.reviewConnection)) return false;
  return failure === 'interrupted' || failure === 'deadline' || failure === 'execution_error';
}

async function authorizedLease(tx:TaskTransaction,claim:TaskClaim){
  const task=await lockLease(tx,claim);
  return task && await workspaceActorAllowed(tx,task.ownerId,task.initiatorId) ? task : undefined;
}

async function settleLocked(tx: TaskTransaction, task: TaskRow, failure: TaskFailure | undefined, retryBaseMs: number) {
  const number = task.attemptCount;
  const identity = attemptIdentity(task.id, number);
  const [attempt] = await tx.select({ dispatched: taskAttempts.dispatchedAt, checkpoint: taskAttempts.checkpointAt })
    .from(taskAttempts).where(and(identity, eq(taskAttempts.state, 'running')));
  if (!attempt) throw new Error('An active task must have an active attempt.');
  if (task.codingBudget) await tx.update(codingRequests).set({ state: 'uncertain', finishedAt: wallTime })
    .where(and(eq(codingRequests.taskId, task.id), eq(codingRequests.attempt, number), eq(codingRequests.state, 'dispatched')));
  if (task.researchLedger.some(({ state }) => state === 'dispatched')) await tx.update(tasks).set({ researchLedger: task.researchLedger.map((source) => source.state === 'dispatched' ? { ...source, state: 'uncertain' } : source) }).where(eq(tasks.id, task.id));
  const terminal = { leaseUntil: null, finishedAt: wallTime };
  const event = { attemptNumber: number };

  if (task.state === 'cancel_requested') {
    await tx.update(taskAttempts).set({ state: 'cancelled', finishedAt: wallTime }).where(identity);
    await changeTask(tx, task.id, 'cancelled', terminal);
    await recordTaskEvent(tx, task.id, { ...event, kind: 'cancelled' });
    return 'cancelled';
  }
  if (attempt.checkpoint) {
    await tx.update(taskAttempts).set({ state: 'completed', finishedAt: wallTime }).where(identity);
    await changeTask(tx, task.id, 'completed', terminal);
    await recordTaskEvent(tx, task.id, { ...event, kind: 'completed' });
    await captureRule(tx,task.id,'task');
    if(task.learn)await suggestCompleted(tx,task.ownerId,task.id);
    return 'completed';
  }
  if (await workspaceActorAllowed(tx,task.ownerId,task.initiatorId) && await parkForChildren(tx, task)) return 'waiting_dependencies';
  if (!failure) throw new Error('Cannot complete a task without a durable result.');
  await tx.update(taskAttempts).set({
    state: failure === 'interrupted' ? 'interrupted' : 'failed', finishedAt: wallTime, failure,
  }).where(identity);
  const previous = number>1 && failure==='execution_error' ? (await tx.select({failure:taskAttempts.failure})
    .from(taskAttempts).where(attemptIdentity(task.id,number-1)))[0]?.failure : null;
  const retryable = !repeatedFailure([previous??null],failure) && permitsRetry(task, Boolean(attempt.dispatched), failure) && number <= (await taskLimits(tx,task)).retries;
  const toolSent = retryable && attempt.dispatched && (await tx.select({ id: toolWork.taskId })
    .from(toolWork).where(eq(toolWork.taskId, task.id)).limit(1)).length > 0;
  if (retryable && !toolSent && await workspaceActorAllowed(tx,task.ownerId,task.initiatorId)) {
    await changeTask(tx, task.id, 'retry_wait', { leaseUntil: null, availableAt: future(retryBaseMs * 2 ** (number - 1)) });
    await recordTaskEvent(tx, task.id, { ...event, kind: 'retry_scheduled', failure });
    return 'retry_wait';
  }
  await changeTask(tx, task.id, 'failed', terminal);
  await recordTaskEvent(tx, task.id, { ...event, kind: 'failed', failure });
  return 'failed';
}

export function taskQueue(db: Database, retryBaseMs = 1000, capacity: TaskCapacity = defaultTaskCapacity) {
  async function save(claim: TaskClaim, progress: Progress, checkpoint: boolean, outcome?: ToolCheckpoint) {
    return db.transaction(async (tx) => {
      const task = await authorizedLease(tx, claim);
      if (task?.state !== 'running' || (checkpoint && await childScope(tx, task) === null)) return false;
      if (checkpoint && task.codingRepositoryId) {
        if (task.codingBudget) {
          const ledger = await tx.select({ state: codingRequests.state }).from(codingRequests)
            .where(and(eq(codingRequests.taskId, task.id), eq(codingRequests.attempt, claim.number)));
          if (!ledger.length || ledger.some(({ state }) => state !== 'reported')) return false;
        }
        const candidate = codingResultSchema.safeParse(progress.codingResult);
        if (!candidate.success || (candidate.data.runtime === 'pi-gateway') !== !!task.codingBudget || (task.codingBudget && !await pinnedCodingAllowed(tx, task))) return false;
        const [repo] = await tx.select({ revision: codingRepositories.revision, plan: codingRepositories.protectedPlan, policy: codingRepositories.policy, github: codingRepositories.githubConnectionId })
          .from(codingRepositories).where(and(eq(codingRepositories.id, task.codingRepositoryId), eq(codingRepositories.ownerId, task.ownerId), eq(codingRepositories.enabled, true))).for('share');
        if (!repo || ((task.codingBudget?.requireVerification || (task.codingBudget && repo.policy)) && !progress.codingEvidence)) return false;
        if (repo.github && !progress.codingChanges) return false;
        if (progress.codingChanges) {
          const parsed = progress.codingChanges.map((item) => candidateFileSchema.safeParse(item));
          const paths = progress.codingChanges.map(({ path }) => path).sort();
          if (candidate.data.runtime !== 'pi-gateway' || paths.length > 12 || paths.length !== new Set(paths).size || parsed.some(({ success }) => !success) ||
            JSON.stringify(paths) !== JSON.stringify([...candidate.data.changedFiles].sort()) || candidateFingerprint(repo.revision, progress.codingChanges) !== candidate.data.candidateSha256) return false;
        }
        if (progress.codingEvidence) {
          const evidence = codingEvidenceSchema.safeParse(progress.codingEvidence);
          if (!evidence.success || candidate.data.runtime !== 'pi-gateway' || candidate.data.candidateSha256 !== evidence.data.candidateSha256 || evidence.data.baseline !== repo.revision || evidence.data.plan !== repo.plan ||
            sha256(candidate.data.diff) !== evidence.data.artifactSha256) return false;
          if (repo.policy && (evidence.data.environment !== repo.policy.environment || evidence.data.policySha256 !== fingerprint('overdot-repository-plan-v1', repo.policy) ||
            evidence.data.checks !== repo.policy.checks.length || !progress.codingChanges || (evidence.data.outcome === 'passed' && progress.codingChanges.some(({ path }) => protectedPath(path, repo.policy))))) return false;
        }
      }
      if ((!task.codingRepositoryId && (progress.codingResult || progress.codingEvidence || progress.codingActivity || progress.codingChanges)) || (!checkpoint && (progress.codingEvidence || progress.codingResult || progress.codingChanges))) return false;
      if (checkpoint && task.maxChildren && !task.joining) {
        const [child] = await tx.select({ id: tasks.id }).from(tasks).where(childrenOf(task)).limit(1);
        if (child) return false;
      }
      if (outcome) {
        const authorized = await authorizedTool(tx, task);
        if (!authorized || authorized.fingerprint !== outcome.fingerprint || authorized.parameters.code !== outcome.result.code || !toolOutputSchema.safeParse(outcome.result).success) return false;
      }
      const [row] = await tx.update(taskAttempts).set({
        ...progress,
        ...(progress.trialCalls?.length === 0 && { trialCalls: sql`coalesce(trial_calls,'[]'::jsonb)` }),
        ...(checkpoint ? { checkpointAt: wallTime } : {}),
      })
        .where(and(attemptIdentity(claim.id, claim.number), sql`${taskAttempts.dispatchedAt} is not null and ${taskAttempts.checkpointAt} is null`))
        .returning({ number: taskAttempts.number });
      if (!row) return false;
      if (outcome) await tx.update(toolWork).set({ executedAt: wallTime, result: outcome.result }).where(eq(toolWork.taskId, claim.id));
      if (checkpoint) await recordTaskEvent(tx, claim.id, { kind: 'checkpoint_saved', attemptNumber: claim.number });
      return true;
    });
  }

  return {
    profiles:profileQueue(db),
    async claim(leaseMs: number, lane: 'agent' | 'coding' = 'agent', onlyTaskId?: string, permitLiveCoding = false) {
      return db.transaction(async (tx) => {
        const id = await nextAdmittedTask(tx, capacity, lane, onlyTaskId, !!onlyTaskId && permitLiveCoding);
        if (!id) return undefined;
        const [task] = await tx.select().from(tasks).where(eq(tasks.id, id));
        if (!task) throw new Error('Admitted task disappeared.');
        if(!await workspaceActorAllowed(tx,task.ownerId,task.initiatorId)) { await cancelTree(tx,task); return undefined; }
        const limits=await taskLimits(tx,task);
        if(task.toolUses>limits.tools){await cancelTree(tx,task);return;}
        const number = task.attemptCount + 1;
        task.toolLimit=Math.min(task.toolLimit,limits.tools);
        if(number===1)task.maxChildren=Math.min(task.maxChildren,limits.children);
        const [running] = await tx.update(tasks).set({ state: 'running', attemptCount: number, leaseUntil: future(leaseMs),
          toolLimit:task.toolLimit,maxChildren:task.maxChildren,
          ...(number===1 && (Number.isFinite(limits.minutes)||task.state==='scheduled'&&task.maxChildren>0) && {
            deadlineAt:sql`least(${tasks.deadlineAt},${future(Math.min(limits.minutes,task.maxChildren?executionLimits.treeMinutes:1440)*60000)})`
          }),
        }).where(eq(tasks.id, task.id)).returning({ deadlineAt: tasks.deadlineAt });
        if (!running) throw new Error('Cannot claim admitted task.');
        await tx.insert(taskAttempts).values({ taskId: task.id, number, startedAt: wallTime });
        await recordTaskEvent(tx, task.id, { kind: 'started', attemptNumber: number });
        return {
          id: task.id, number, ownerId: task.ownerId, agentId: task.agentId, provider: task.provider, locale: task.locale, codingRepositoryId: task.codingRepositoryId, codingBudget: task.codingBudget,
          parentId: task.parentId, deadlineAt: running.deadlineAt, joining: task.joining, maxChildren: task.maxChildren, toolLimit: task.toolLimit, includeRepositoryKnowledge: task.includeRepositoryKnowledge,
          sourceLabels:task.connectorPin?.extras?await Promise.all([task.connectorPin,...task.connectorPin.extras].map(async pin=>(await tx.execute<{name:string}>(sql`select name from studio_connector where id=${pin.id} and owner_id=${task.ownerId} and revision=${pin.revision} and enabled and state='ready'`)).rows[0]?.name??'')):undefined,
          learn:task.learn,initiatorId:task.initiatorId,navigation:task.navigation,connectorPin:task.connectorPin,secondaryProvider:task.secondaryProvider,secondaryModel:task.secondaryModel, model: task.model, reasoningEffort: task.reasoningEffort, catalogConnection: task.catalogConnection, reviewConnection: task.reviewConnection,
          instructions: task.instructions, skills: task.skills, prompt: task.objective, history: [],
          projectId: task.projectId, includeKnowledge: task.includeKnowledge, researchUrls: task.researchUrls, searchWeb: task.searchWeb, documentFormat: task.documentFormat,
        };
      });
    },
    references: (scope: ProjectReferenceScope) => referencesForRun(db, scope),
    expireApprovals: () => expireApprovals(db),
    advanceTrees: () => advanceTrees(db),
    async prepare(claim: TaskClaim) {
      return db.transaction(async (tx) => {
        const task = await authorizedLease(tx, claim);
        if (task?.state !== 'running') return null;
        const scope = await childScope(tx, task);
        if (scope === null) return null;
        const [trial] = task.skills.length === 1 ? (await tx.execute<{ simulation: number | null }>(
          sql`select simulation from skill_trial where owner_id=${task.ownerId} and (baseline=${task.id} or candidate=${task.id})`,
        )).rows : [];
        const shareKnowledge = task.includeKnowledge && (scope?.knowledgeAccess ?? await agentAllowsKnowledge(tx, task.ownerId, task.agentId));
        const references = shareKnowledge ? await referencesForRun(tx, { ...task, prompt: task.objective }, !!scope,async summary=>{
          await tx.update(taskAttempts).set({selection:summary}).where(attemptIdentity(task.id,claim.number));
        }) : [];
        const attachments = await attachedContext(tx, task.ownerId, task, task.attachmentIds,task.objective);
        if(!mayUseAttachments(task,attachments,task.attachmentIds.length)) return null;
        const documentPages = documentReceipts(attachments);
        if (documentPages.length) await tx.update(taskAttempts).set({ documentPages }).where(attemptIdentity(task.id,claim.number));
        return {
          trial: !!trial, simulateTools: trial?.simulation === 1,
          eventData:task.eventData, references, attachments, shareKnowledge, collaborators: claim.number < maxTaskAttempts ? await availableCollaborators(tx, task) : [],
          results: task.joining ? await delegatedResults(tx, task) : undefined, priorWork: task.joining ? await priorWork(tx, task) : undefined,
        };
      });
    },
    async delegate(claim: TaskClaim, input: Delegation, fallback: readonly OpenAIModel[] = []) {
      return db.transaction(async (tx) => {
        const task = await authorizedLease(tx, claim);
        return task?.state === 'running' ? delegateLocked(tx, task, input, fallback) : null;
      });
    },
    async waitForChildren(claim: TaskClaim) {
      return db.transaction(async (tx) => {
        const task = await authorizedLease(tx, claim);
        return task ? parkForChildren(tx, task) : false;
      });
    },
    async reserveCodingRequest(claim: TaskClaim, sequence: number, model: string, reserved: number, fallback: readonly OpenAIModel[] = []) {
      return db.transaction(async (tx) => {
        const task = await authorizedLease(tx, claim);
        return !!task && await reserveCoding(tx, task, sequence, model, reserved, fallback);
      });
    },
    settleCodingRequest: (claim: TaskClaim, sequence: number, state: 'reported' | 'uncertain' | 'rejected', usage?: ModelUsage) => settleCodingRequest(db, claim, sequence, state, usage),
    async reserveResearch(claim: TaskClaim, index: number) {
      return db.transaction(async (tx) => {
        const task = await authorizedLease(tx, claim);
        if (task?.state !== 'running' || task.researchLedger.length !== index || task.researchLedger.some(({ state }) => state === 'dispatched')) return undefined;
        const [attempt] = await tx.select({ id: taskAttempts.taskId }).from(taskAttempts).where(and(attemptIdentity(claim.id, claim.number), sql`${taskAttempts.dispatchedAt} is not null and ${taskAttempts.checkpointAt} is null`));
        const next = researchSnapshots(task.researchUrls, task.researchLedger)[index];
        if (!attempt || !next || next.state !== 'pending' || !await admitService(tx,task.ownerId,'public_source',`task:${task.id}:source:${index+1}`)) return undefined;
        const dispatched: ResearchSource = { ...next, state: 'dispatched' };
        await tx.update(tasks).set({ researchLedger: [...task.researchLedger, dispatched] }).where(eq(tasks.id, task.id));
        return dispatched;
      });
    },
    async completeResearch(claim: TaskClaim, source: ResearchSource, content: SourceContent | null) {
      return db.transaction(async (tx) => {
        const task = await lockLease(tx, claim);
        const dispatched = task?.researchLedger.at(-1);
        if (task?.state !== 'running' || !dispatched || dispatched.state !== 'dispatched' || source.citation !== dispatched.citation || source.url !== dispatched.url) return undefined;
        const checked = sourceContent.safeParse(content);
        const result: ResearchSource = { ...dispatched, state: checked.success ? 'retrieved' : 'unavailable', content: checked.success ? checked.data : null };
        await tx.update(tasks).set({ researchLedger: [...task.researchLedger.slice(0, -1), result] }).where(eq(tasks.id, task.id));
        return result;
      });
    },
    async switchModel(claim:TaskClaim,model:string){
      return db.transaction(async tx=>{
        const task=await authorizedLease(tx,claim);
        if(task?.state!=='running'||task.secondaryModel!==model||task.codingRepositoryId||task.joining||task.toolUses>0||task.attemptCount!==1)return false;
        const changed=await tx.update(tasks).set({model,originalProvider:sql`provider`,provider:sql`coalesce(secondary_provider,provider)`,secondaryProvider:null,reasoningEffort:sql`case when secondary_provider is null then reasoning_effort end`,originalModel:sql`model`,secondaryModel:null}).where(and(eq(tasks.id,claim.id),sql`exists(select from agent_fallback f where f.owner_id=${task.ownerId} and f.agent_id=${task.agentId} and f.primary_model=${task.model} and f.secondary=${model} and f.secondary_provider is not distinct from ${tasks.secondaryProvider})`)).returning({id:tasks.id});
        return !!changed.length;
      });
    },
    async reserveModelRequest(claim: TaskClaim, fallback: readonly OpenAIModel[] = [], references: import('@overdot/core').KnowledgeReference[]=[]) {
      return db.transaction(async (tx) => {
        const task = await authorizedLease(tx, claim);
        if (task?.state !== 'running' || task.codingRepositoryId || task.provider === 'deterministic' || await childScope(tx, task) === null || !permitsModel(task, await effectiveAccountModels(tx, task.ownerId, fallback))) return false;
        if(task.attachmentIds.length&&!mayUseAttachments(task,await attachedContext(tx,task.ownerId,task,task.attachmentIds),task.attachmentIds.length)) return false;
        const identity=attemptIdentity(claim.id,claim.number);
        const [attempt]=await tx.select({count:taskAttempts.modelRequests}).from(taskAttempts).where(and(identity,sql`${taskAttempts.dispatchedAt} is not null and ${taskAttempts.checkpointAt} is null`)).for('update');
        const recall=await recallReceipt(tx,task,references);
        if(recall===false)return false;
        const [flow] = task.rehearsal ? (await tx.execute<{id:string; available:boolean}>(sql`
          select id,requests<request_cap as available from work_chain
          where owner_id=${task.ownerId} and current_task=${task.id} and status='running' for update`)).rows : [];
        if (flow && !flow.available) return false;
        const [suite]=task.rehearsal ? (await tx.execute<{suite:string; available:boolean}>(sql`
          select b.suite,b.requests<b.request_cap as available from evaluation_budget b
          join case_execution e using(owner_id,suite) where e.owner_id=${task.ownerId} and e.task_id=${task.id} for update of b`)).rows : [];
        if(suite&&!suite.available)return false;
        const reservePolicy=await taskRequestAllowed(tx,task);
        if(!reservePolicy)return false;
        if(!attempt || attempt.count>=executionLimits.requestsPerPhase || !await reserveRequest(tx,task,`task:${claim.id}:${claim.number}:request:${attempt.count+1}`)) return false;
        await reservePolicy();
        if(suite)await tx.execute(sql`update evaluation_budget set requests=requests+1 where owner_id=${task.ownerId} and suite=${suite.suite}`);
        if (flow) await tx.execute(sql`update work_chain set requests=requests+1 where id=${flow.id}`);
        await tx.update(taskAttempts).set({recall,modelRequests:attempt.count+1}).where(identity);
        return true;
      });
    },
    async observeUsage(claim: TaskClaim, usage: ModelUsage) {
      const parsed = usageSchema.safeParse(usage);
      if (parsed.success) await db.update(taskAttempts).set({ usage: parsed.data }).where(and(attemptIdentity(claim.id, claim.number), sql`${taskAttempts.modelRequests} > 0 and ${taskAttempts.usage} is null`));
    },
    async admitTool(claim: TaskClaim, tool?: ControlledTool, fingerprint?: string) {
      return db.transaction(async (tx) => {
        const task = await authorizedLease(tx, claim);
        if (task?.state !== 'running') return 'interrupted' as const;
        if (fingerprint !== undefined) {
          const action = await authorizedTool(tx, task);
          if (!action || action.fingerprint !== fingerprint) return 'tool_unavailable' as const;
        } else if (tool) {
          const connection = tool === 'read_catalog' ? task.catalogConnection : task.reviewConnection;
          if (!connection || !await allowsScopedTool(tx, task, connection, tool)) return 'tool_unavailable' as const;
        } else if (await childScope(tx, task) === null) return 'delegation_denied' as const;
        return await consumeTool(tx, task) ? undefined : 'execution_budget' as const;
      });
    },
    async recordSimulation(claim: TaskClaim, tool: ControlledTool, parameters: ToolArguments) {
      return db.transaction(async tx => {
        const task = await authorizedLease(tx, claim);
        if (task?.state !== 'running' || task.catalogConnection || task.reviewConnection) return false;
        const call = tool + ':' + toolArgumentsSchema.parse(parameters).code;
        const [row] = await tx.update(taskAttempts).set({
          trialCalls: sql`coalesce(trial_calls,'[]'::jsonb) || jsonb_build_array(${call}::text)`,
        }).where(and(attemptIdentity(task.id,claim.number), sql`dispatched_at is not null and checkpoint_at is null
          and exists(select from skill_trial where owner_id=${task.ownerId} and simulation=1 and (baseline=${task.id} or candidate=${task.id}))`))
          .returning({ number: taskAttempts.number });
        return !!row && await consumeTool(tx,task);
      });
    },
    async allowsModelTool(claim: TaskClaim, tool: ControlledTool) {
      return db.transaction(async (tx) => {
        const task = await authorizedLease(tx, claim);
        const connection = tool === 'read_catalog' ? task?.catalogConnection : task?.reviewConnection;
        return !!connection && task?.state === 'running' && await allowsScopedTool(tx, task, connection, tool);
      });
    },
    async propose(claim: TaskClaim, input: ToolArguments) {
      return db.transaction(async (tx) => {
        const task = await authorizedLease(tx, claim);
        if (task?.state !== 'running' || !task.reviewConnection || claim.number >= maxTaskAttempts || task.toolLimit - task.toolUses < 2 ||
          !await allowsScopedTool(tx, task, task.reviewConnection, 'stage_review')) return false;
        if (!task.joining) {
          const [child] = await tx.select({ id: tasks.id }).from(tasks).where(childrenOf(task)).limit(1);
          if (child) return false;
        }
        const parameters = toolArgumentsSchema.parse(input);
        const [attempt] = await tx.update(taskAttempts).set({ state: 'suspended', finishedAt: wallTime })
          .where(and(attemptIdentity(claim.id, claim.number), eq(taskAttempts.state, 'running'), sql`${taskAttempts.dispatchedAt} is not null and ${taskAttempts.checkpointAt} is null`))
          .returning({ number: taskAttempts.number });
        if (!attempt) return false;
        await consumeTool(tx, task);
        await tx.insert(toolWork).values({ taskId: task.id, ownerId: task.ownerId, connectionId: task.reviewConnection, tool: 'stage_review', parameters,
          state: 'pending', expiresAt: sql`least(${task.deadlineAt?.toISOString() ?? null}::timestamptz, ${wallTime} + interval '30 minutes')`, proposedByAttempt: attempt.number,
          fingerprint: fingerprintFor(task.ownerId, task.id, task.agentId, task.reviewConnection, 'stage_review', parameters),
        });
        await changeTask(tx, task.id, 'awaiting_approval', { leaseUntil: null });
        await recordTaskEvent(tx, task.id, { kind: 'approval_requested', attemptNumber: attempt.number });
        return true;
      });
    },
    async tool(claim: TaskClaim) {
      return db.transaction(async (tx) => {
        const task = await authorizedLease(tx, claim);
        if (task?.state !== 'running') return null;
        return authorizedTool(tx, task);
      });
    },
    async renew(claim: TaskClaim, leaseMs: number, fallback: readonly OpenAIModel[] = []) {
      return db.transaction(async (tx) => {
        const task = await authorizedLease(tx, claim);
        if (task?.state !== 'running' || (task.codingBudget && !await canUseCodingGateway(tx, task, fallback))) return false;
        await changeTask(tx, task.id, 'running', { leaseUntil: future(leaseMs) });
        return true;
      });
    },
    async beginDispatch(claim: TaskClaim, fallback: readonly OpenAIModel[] = []) {
      return db.transaction(async (tx) => {
        const task = await authorizedLease(tx, claim);
        if (task?.state !== 'running' || await childScope(tx, task) === null) return false;
        if (task.codingRepositoryId) {
          if (task.codingBudget && !await canUseCodingGateway(tx, task, fallback)) return false;
          const [row] = await tx.select({ id: codingRepositories.id }).from(codingRepositories).where(and(eq(codingRepositories.ownerId, task.ownerId), eq(codingRepositories.id, task.codingRepositoryId), eq(codingRepositories.enabled, true))).for('share');
          if (!row) return false;
        }
        const [row] = await tx.update(taskAttempts).set({ dispatchedAt: wallTime })
          .where(and(attemptIdentity(claim.id, claim.number), sql`${taskAttempts.dispatchedAt} is null`)).returning({ number: taskAttempts.number });
        return Boolean(row);
      });
    },
    progress: (claim: TaskClaim, progress: Progress) => save(claim, progress, false),
    checkpoint: (claim: TaskClaim, progress: Progress, outcome?: ToolCheckpoint) => save(claim, progress, true, outcome),
    async settle(claim: TaskClaim, failure?: TaskFailure) {
      return db.transaction(async (tx) => {
        const task = await lockLease(tx, claim);
        return task ? settleLocked(tx, task, failure, retryBaseMs) : undefined;
      });
    },
    async reconcileExpired() {
      return db.transaction(async (tx) => {
        const expired = await tx.select().from(tasks).where(and(inArray(tasks.state, inFlight), sql`${tasks.leaseUntil} <= ${wallTime}`))
          .orderBy(tasks.leaseUntil, tasks.id).limit(1).for('update', { skipLocked: true });
        for (const task of expired) await settleLocked(tx, task, 'interrupted', retryBaseMs);
        return expired.length;
      });
    },
  };
}

export type TaskQueue = ReturnType<typeof taskQueue>;
export type ClaimedTask = NonNullable<Awaited<ReturnType<TaskQueue['claim']>>>;
