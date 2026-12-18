import { randomUUID } from 'node:crypto';
import { fingerprint } from '@overdot/core/digest';
import { repoReferencesSchema, reviewPolicySchema, type RepoReference } from '@overdot/core/trust';
import { codingProvider, permitsModel, type CodingOutcome, type Locale, type ModelPermission, type OpenAIModel } from '@overdot/core';
import { codingBudgetSchema, codingProfileSchema, codingTaskInput, liveProbeCaps, registerCodingSchema, repositoryKnowledgeSchema, type CodingEvidence, type CodingProfile, type CodingRegistration, type CodingResult, type CodingTaskInput } from '@overdot/core/coding';
import { and, asc, desc, eq, isNotNull, sql } from 'drizzle-orm';
import type { Database } from './database';
import { effectiveOpenAIModels } from './model-control';
import { agentCollaborators, agents, codingProfiles, codingRepositories, githubConnections, tasks, workspaces } from './schema';
import { recordTaskEvent, taskIdentity, taskTitle, type TaskRow, type TaskTransaction } from './task-storage';

const fields = { id: codingRepositories.id, name: codingRepositories.name, revision: codingRepositories.revision, branch: codingRepositories.branch, protectedPlan: codingRepositories.protectedPlan, generic: codingRepositories.generic, knowledge: codingRepositories.knowledge,
  githubSource: codingRepositories.githubSource, references: codingRepositories.references,
  policyTitle: sql<string | null>`${codingRepositories.policy}->>'title'`,
};
const scope = (ownerId: string, id: string) => and(eq(codingRepositories.ownerId, ownerId), eq(codingRepositories.id, id));
const readySource = sql`(${codingRepositories.githubConnectionId} is null or exists (select 1 from ${githubConnections} where
  ${githubConnections.id} = ${codingRepositories.githubConnectionId} and ${githubConnections.enabled} and ${githubConnections.status} = 'ready'))`;

export function codingOutcome(state: TaskRow['state'], candidate: CodingResult | null, evidence: CodingEvidence | null): CodingOutcome {
  const found = state === 'completed' && candidate?.runtime === 'pi-gateway' ? candidate : undefined;
  return { candidate: found?.diff ? 'available' : 'none', protectedOutcome: found && evidence ? evidence.outcome : 'not_run', changedFiles: found?.changedFiles.length ?? 0 };
}

export async function registerCodingRepository(db: Database, input: CodingRegistration) {
  const values = registerCodingSchema.parse(input);
  if (values.policy && (values.protectedPlan !== 'repository-v1' || values.policy.baseline !== values.revision)) return false;
  if (values.protectedPlan === 'repository-v1' && !values.policy) return false;
  return db.transaction(async (tx) => {
    const [workspace] = await tx.select({ id: workspaces.ownerId }).from(workspaces).where(eq(workspaces.ownerId, values.ownerId)).for('no key update');
    if (!workspace) return false;
    const [prior] = await tx.select().from(codingRepositories).where(eq(codingRepositories.id, values.id));
    if (prior) return prior.enabled && prior.ownerId === values.ownerId && prior.revision === values.revision && prior.name === values.name && prior.branch === values.branch && prior.generic === !!values.generic && prior.protectedPlan === (values.protectedPlan ?? null) && fingerprint('policy', prior.policy ?? null) === fingerprint('policy', values.policy ?? null);
    const rows = await tx.select({ id: codingRepositories.id }).from(codingRepositories).where(and(eq(codingRepositories.ownerId, values.ownerId), eq(codingRepositories.enabled, true))).limit(8);
    if (rows.length >= 8) return false;
    await tx.insert(codingRepositories).values(values);
    return true;
  });
}

export async function protectGitHubRevision(db: Database, id: string, raw: unknown) {
  const policy = reviewPolicySchema.parse(raw);
  return db.transaction(async (tx) => {
    const [repo] = await tx.select().from(codingRepositories).where(and(eq(codingRepositories.id, id), eq(codingRepositories.enabled, true), isNotNull(codingRepositories.githubConnectionId))).for('update');
    if (!repo?.snapshot || policy.baseline !== repo.revision || !repo.snapshot.some(({ path }) => path === policy.module)) return null;
    if (!repo.policy) {
      await tx.update(codingRepositories).set({ policy, protectedPlan: 'repository-v1' }).where(eq(codingRepositories.id, id));
      return id;
    }
    if (fingerprint('policy', repo.policy) === fingerprint('policy', policy)) return id;
    const rows = await tx.select({ id: codingRepositories.id }).from(codingRepositories).where(and(eq(codingRepositories.ownerId, repo.ownerId), eq(codingRepositories.enabled, true))).limit(8);
    if (rows.length === 8) return null;
    const next = randomUUID();
    await tx.insert(codingRepositories).values({ ...repo, id: next, policy, createdAt: new Date() });
    return next;
  });
}

export function scopedRepositoryContext(objective: string, note: string, records: readonly RepoReference[]) {
  const query = new Set(objective.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 2));
  const associated = records.map((record) => ({ record, score: `${record.kind} ${record.source} ${record.text}`.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => query.has(word)).length }))
    .filter(({ score }) => score > 0).sort((a, b) => b.score - a.score).slice(0, 3).map(({ record }) => record);
  return [note, ...associated.map(({ kind, source, text }) => `[${kind}] ${source}: ${text}`)].filter(Boolean).join('\n').slice(0, 1200);
}

export function revokeCodingRepository(db: Database, id: string) {
  return db.update(codingRepositories).set({ enabled: false, snapshot: null }).where(eq(codingRepositories.id, id));
}

export async function activeCodingProfile(tx: TaskTransaction, ownerId: string, agentId: string, repositoryId?: string) {
  const [binding] = await tx.select({ repositoryId: codingProfiles.repositoryId, budget: codingProfiles.budget, revision: codingRepositories.revision, plan: codingRepositories.protectedPlan })
    .from(codingProfiles).innerJoin(codingRepositories, and(eq(codingRepositories.ownerId, ownerId), eq(codingRepositories.id, codingProfiles.repositoryId)))
    .where(and(eq(codingProfiles.ownerId, ownerId), eq(codingProfiles.agentId, agentId), eq(codingRepositories.enabled, true), readySource, repositoryId ? eq(codingProfiles.repositoryId, repositoryId) : undefined)).for('share');
  return binding;
}

export async function pinnedCodingAllowed(tx: TaskTransaction, task: TaskRow) {
  if (!task.codingBudget || !task.codingRepositoryId) return false;
  const binding = await activeCodingProfile(tx, task.ownerId, task.agentId, task.codingRepositoryId);
  const [agent] = await tx.select({ toolLimit: agents.toolLimit }).from(agents).where(and(eq(agents.ownerId, task.ownerId), eq(agents.id, task.agentId))).for('share');
  return binding && agent && task.toolLimit <= agent.toolLimit && task.codingBudget.requests <= binding.budget.requests && task.codingBudget.tokenBudget <= binding.budget.tokenBudget &&
    task.codingBudget.outputTokens <= binding.budget.outputTokens && (!binding.budget.requireVerification || task.codingBudget.requireVerification);
}

export async function eligibleCodingProbe(db: Database, id: string, fallback: (ownerId: string) => readonly OpenAIModel[]) {
  return db.transaction(async (tx) => {
    const [task] = await tx.select().from(tasks).where(and(eq(tasks.id, id), eq(tasks.state, 'queued'), eq(tasks.attemptCount, 0), eq(tasks.provider, 'openai'), eq(tasks.model, 'gpt-5.4-nano')));
    if (!task || !task.codingBudget || !task.codingRepositoryId || task.parentId || task.includeRepositoryKnowledge || task.codingBudget.requests > liveProbeCaps.requests || task.codingBudget.outputTokens > liveProbeCaps.outputPerRequest ||
      task.codingBudget.requests * task.codingBudget.outputTokens > liveProbeCaps.totalOutput || task.codingBudget.tokenBudget > liveProbeCaps.inputReservation || !task.codingBudget.requireVerification || !await pinnedCodingAllowed(tx, task) ||
      !permitsModel(task, await effectiveOpenAIModels(tx, task.ownerId, fallback(task.ownerId)))) return null;
    const binding = await activeCodingProfile(tx, task.ownerId, task.agentId, task.codingRepositoryId);
    return binding?.plan === 'addition-v1' ? { ownerId: task.ownerId, repositoryId: binding.repositoryId, revision: binding.revision } : null;
  });
}

export function codingRepository(db: Database, ownerId: string) {
  return {
    list: () => db.select(fields).from(codingRepositories).where(and(eq(codingRepositories.ownerId, ownerId), eq(codingRepositories.enabled, true))).orderBy(asc(codingRepositories.createdAt)).limit(8),
    profiles: () => db.select().from(codingProfiles).where(eq(codingProfiles.ownerId, ownerId)).limit(50),
    async saveProfile(input: CodingProfile, permits: ModelPermission) {
      const { agentId, repositoryId, ...budget } = codingProfileSchema.parse(input);
      return db.transaction(async (tx) => {
        const [agent] = await tx.select().from(agents).where(and(eq(agents.ownerId, ownerId), eq(agents.id, agentId))).for('share');
        const [repo] = await tx.select(fields).from(codingRepositories).where(and(scope(ownerId, repositoryId), eq(codingRepositories.enabled, true))).for('share');
        if (!agent || !repo) return 'notFound' as const;
        if (!codingProvider(agent.provider) || !permits(agent)) return 'providerUnavailable' as const;
        if ((budget.requireVerification || agent.provider === 'deterministic') && !repo.protectedPlan) return 'invalid' as const;
        await tx.insert(codingProfiles).values({ ownerId, agentId, repositoryId, budget }).onConflictDoUpdate({ target: codingProfiles.agentId, set: { repositoryId, budget } });
        return 'saved' as const;
      });
    },
    async removeProfile(agentId: string) {
      const [row] = await db.delete(codingProfiles).where(and(eq(codingProfiles.ownerId, ownerId), eq(codingProfiles.agentId, agentId))).returning({ id: codingProfiles.agentId });
      return !!row;
    },
    async saveKnowledge(input: unknown) {
      const { repositoryId, text } = repositoryKnowledgeSchema.parse(input);
      const [row] = await db.update(codingRepositories).set({ knowledge: text }).where(and(scope(ownerId, repositoryId), eq(codingRepositories.enabled, true))).returning({ id: codingRepositories.id });
      return !!row;
    },
    async saveReferences(input: unknown) {
      const { repositoryId, records } = repoReferencesSchema.parse(input);
      const [row] = await db.update(codingRepositories).set({ references: records }).where(and(scope(ownerId, repositoryId), eq(codingRepositories.enabled, true))).returning({ id: codingRepositories.id });
      return !!row;
    },
    async recent(repositoryId?: string) {
      const rows = await db.select({ ...taskIdentity, title: tasks.title, createdAt: tasks.createdAt }).from(tasks)
        .where(and(eq(tasks.ownerId, ownerId), repositoryId ? eq(tasks.codingRepositoryId, repositoryId) : isNotNull(tasks.codingRepositoryId))).orderBy(desc(tasks.createdAt), desc(tasks.id)).limit(24);
      return rows.map(({ createdAt, ...item }) => ({ ...item, createdAt: createdAt.toISOString() }));
    },
    async get(id: string) {
      const [row] = await db.select({ ...fields, policy: codingRepositories.policy, snapshot: codingRepositories.snapshot }).from(codingRepositories).where(and(scope(ownerId, id), eq(codingRepositories.enabled, true), readySource));
      return row;
    },
    async delegationOptions() {
      return db.select({ id: codingRepositories.id, revision: codingRepositories.revision, name: codingRepositories.name, agentId: codingProfiles.agentId, parentAgentId: agentCollaborators.agentId }).from(codingProfiles)
        .innerJoin(codingRepositories, and(eq(codingRepositories.ownerId, ownerId), eq(codingProfiles.repositoryId, codingRepositories.id), eq(codingRepositories.enabled, true)))
        .innerJoin(agentCollaborators, and(eq(agentCollaborators.ownerId, ownerId), eq(agentCollaborators.collaboratorId, codingProfiles.agentId)))
        .innerJoin(agents, and(eq(agents.ownerId, ownerId), eq(agents.id, codingProfiles.agentId), eq(agents.acceptDelegation, true)))
        .where(eq(codingProfiles.ownerId, ownerId)).orderBy(asc(agentCollaborators.agentId), asc(codingProfiles.agentId)).limit(100);
    },
    async create(input: CodingTaskInput, locale: Locale, permits: ModelPermission = (choice) => permitsModel(choice, [])) {
      const { requestId, repositoryId, objective, agentId, includeRepositoryKnowledge = false } = codingTaskInput.parse(input);
      return db.transaction(async (tx) => {
        const [workspace] = await tx.select({ id: workspaces.ownerId }).from(workspaces).where(eq(workspaces.ownerId, ownerId)).for('no key update');
        if (!workspace) return 'notFound' as const;
        const [existing] = await tx.select({ ...taskIdentity, objective: tasks.objective, repository: tasks.codingRepositoryId, agentId: tasks.agentId, codingBudget: tasks.codingBudget, parentId: tasks.parentId, includeRepositoryKnowledge: tasks.includeRepositoryKnowledge }).from(tasks)
          .where(and(eq(tasks.ownerId, ownerId), eq(tasks.requestId, requestId)));
        if (existing) return !existing.parentId && existing.objective === objective && existing.repository === repositoryId && existing.includeRepositoryKnowledge === includeRepositoryKnowledge && (agentId ? !!existing.codingBudget && existing.agentId === agentId : !existing.codingBudget) ? { id: existing.id, state: existing.state } : 'idempotencyConflict' as const;
        const [repo] = await tx.select(fields).from(codingRepositories).where(and(scope(ownerId, repositoryId), eq(codingRepositories.enabled, true))).for('share');
        if (!repo) return 'notFound' as const;
        const [occupied] = await tx.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.ownerId, ownerId), isNotNull(tasks.codingRepositoryId), sql`${tasks.state} not in ('failed','completed','cancelled')`)).limit(1);
        if (occupied) return 'busy' as const;
        const [agent] = await tx.select().from(agents).where(and(eq(agents.ownerId, ownerId), agentId ? eq(agents.id, agentId) : undefined)).orderBy(asc(agents.createdAt), asc(agents.id)).limit(1);
        if (!agent) return 'notFound' as const;
        if (includeRepositoryKnowledge && !agentId) return 'invalid' as const;
        const profile = agentId ? await activeCodingProfile(tx, ownerId, agentId, repo.id) : undefined;
        if ((agentId && !profile) || (!agentId && repo.generic)) return 'notFound' as const;
        if (profile && (!codingProvider(agent.provider) || !permits(agent))) return 'providerUnavailable' as const;
        if (profile && (agent.provider === 'deterministic' || profile.budget.requireVerification) && !profile.plan) return 'invalid' as const;
        const [job] = await tx.insert(tasks).values({ ownerId, requestId, agentId: agent.id, provider: profile ? agent.provider : 'deterministic',
          model: profile ? agent.model : null, reasoningEffort: profile ? agent.reasoningEffort : null, agentName: profile ? agent.name : null,
          instructions: '', objective, title: taskTitle(objective), locale, codingRepositoryId: repo.id, toolLimit: profile ? agent.toolLimit : 3,
          codingBudget: profile ? codingBudgetSchema.parse(profile.budget) : null, includeRepositoryKnowledge,
        })
          .onConflictDoNothing().returning(taskIdentity);
        if (!job) return 'busy' as const;
        await recordTaskEvent(tx, job.id, { kind: 'queued' });
        return job;
      });
    },
  };
}
