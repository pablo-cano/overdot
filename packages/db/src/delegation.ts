import { codingProvider, delegationSchema, executionLimits, maxTaskAttempts, permitsModel, type DelegatedResult, type Delegation, type OpenAIModel } from '@overdot/core';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { activeCodingProfile, codingOutcome } from './coding';
import { availableCollaborators } from './agent-collaboration';
import type { Database } from './database';
import { effectiveAccountModels } from './model-control';
import { agents, taskAttempts, tasks, workspaces } from './schema';
import { admittedAgentInstructions } from './skills';
import { attemptIdentity, cancelTree, changeTask, consumeTool, recordTaskEvent, taskTitle, wallTime, type TaskRow, type TaskTransaction } from './task-storage';
import { connectionAllows } from './tool-work';

const terminal = ['completed', 'failed', 'cancelled'] as const;
export const childrenOf = (task: Pick<TaskRow, 'id' | 'ownerId'>) => and(eq(tasks.ownerId, task.ownerId), eq(tasks.parentId, task.id));

export async function delegateLocked(tx: TaskTransaction, task: TaskRow, input: Delegation, fallback: readonly OpenAIModel[]) {
  const parsed = delegationSchema.safeParse(input);
  if (!parsed.success || task.parentId || task.joining || !task.deadlineAt || task.attemptCount >= maxTaskAttempts) return null;
  const assignments = parsed.data.assignments;
  if (new Set(assignments.map(({ agentId }) => agentId)).size !== assignments.length || assignments.some(({ agentId }) => agentId === task.agentId)) return null;
  const [dispatched] = await tx.select({ id: taskAttempts.taskId }).from(taskAttempts).where(and(attemptIdentity(task.id, task.attemptCount),
    eq(taskAttempts.state, 'running'), sql`${taskAttempts.dispatchedAt} is not null and ${taskAttempts.checkpointAt} is null and ${task.deadlineAt.toISOString()}::timestamptz > ${wallTime}`));
  if (!dispatched) return null;
  const existing = await tx.select({ id: tasks.id, agentId: tasks.agentId, objective: tasks.objective, includeKnowledge: tasks.includeKnowledge, codingId: tasks.codingRepositoryId }).from(tasks).where(childrenOf(task));
  if (existing.length) {
    if (existing.length !== assignments.length) return null;
    const matching = assignments.map((assignment) => existing.find((row) => row.agentId === assignment.agentId && row.objective === assignment.objective && row.includeKnowledge === assignment.includeKnowledge && row.codingId === (task.codingConsentAgentId === assignment.agentId ? task.codingConsentId : null)));
    return matching.every((row) => row !== undefined) ? matching.map((row) => ({ id: row.id, agentId: row.agentId })) : null;
  }
  if (assignments.length > task.maxChildren) return null;
  const members = await tx.select().from(agents).where(and(eq(agents.ownerId, task.ownerId), inArray(agents.id, [task.agentId, ...assignments.map(({ agentId }) => agentId)])))
    .orderBy(asc(agents.id)).for('share');
  const source = members.find(({ id }) => id === task.agentId);
  if (!source || assignments.length > source.maxChildren) return null;
  const eligible = await availableCollaborators(tx, task);
  const models = members.some(({ provider }) => provider !== 'deterministic') ? await effectiveAccountModels(tx, task.ownerId, fallback) : [];
  const rows: (typeof tasks.$inferInsert)[] = [];
  for (const assignment of assignments) {
    const agent = members.find(({ id }) => id === assignment.agentId);
    if (!agent || !eligible.some(({ id }) => id === agent.id) || !permitsModel(agent, models)) return null;
    if (task.codingConsentId && task.codingConsentAgentId === agent.id) {
      const binding = await activeCodingProfile(tx, task.ownerId, agent.id, task.codingConsentId);
      if (!codingProvider(agent.provider) || !binding || ((agent.provider === 'deterministic' || binding.budget.requireVerification) && !binding.plan) || assignment.includeKnowledge) return null;
      await tx.select({ id: workspaces.ownerId }).from(workspaces).where(eq(workspaces.ownerId, task.ownerId)).for('no key update');
      const [busy] = await tx.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.ownerId, task.ownerId), sql`${tasks.codingRepositoryId} is not null and ${tasks.state} not in ('failed','completed','cancelled')`)).limit(1);
      if (busy) return null;
      rows.push({ ...assignment, initiatorId:task.initiatorId, requestId: crypto.randomUUID(), ownerId: task.ownerId, agentName: agent.name, parentId: task.id, projectId: task.projectId,
        deadlineAt: task.deadlineAt, locale: task.locale, title: taskTitle(assignment.objective), provider: agent.provider, model: agent.model, reasoningEffort: agent.reasoningEffort,
        instructions: '', toolLimit: Math.min(task.toolLimit, agent.toolLimit), codingRepositoryId: binding.repositoryId, codingBudget: binding.budget, includeRepositoryKnowledge: task.includeRepositoryKnowledge,
      });
      continue;
    }
    if (assignment.includeKnowledge && (!task.projectId || !task.includeKnowledge || !source.knowledgeAccess || !agent.knowledgeAccess)) return null;
    const [catalogConnection, reviewConnection] = await Promise.all((['read_catalog', 'stage_review'] as const).map(async (tool) => {
      const connection = tool === 'read_catalog' ? task.catalogConnection : task.reviewConnection;
      if (!connection || !await connectionAllows(tx, task.ownerId, task.agentId, connection, tool) || !await connectionAllows(tx, task.ownerId, agent.id, connection, tool)) return null;
      return connection;
    }));
    const [procedures] = await tx.select(admittedAgentInstructions).from(agents).where(and(eq(agents.ownerId, task.ownerId), eq(agents.id, agent.id)));
    if (!procedures) return null;
    rows.push({
      ...assignment, initiatorId:task.initiatorId, requestId: crypto.randomUUID(), ownerId: task.ownerId, agentName: agent.name,
      parentId: task.id, projectId: task.projectId, deadlineAt: task.deadlineAt, locale: task.locale,
      title: taskTitle(assignment.objective), provider: agent.provider, model: agent.model, reasoningEffort: agent.reasoningEffort,
      ...procedures, catalogConnection, reviewConnection, toolLimit: Math.min(task.toolLimit, agent.toolLimit),
    });
  }
  if (!await consumeTool(tx, task)) return null;
  const children = await tx.insert(tasks).values(rows).returning({ id: tasks.id, agentId: tasks.agentId });
  for (const { id } of children) await recordTaskEvent(tx, id, { kind: 'queued' });
  await recordTaskEvent(tx, task.id, { kind: 'delegated', attemptNumber: task.attemptCount });
  return children;
}

export async function parkForChildren(tx: TaskTransaction, task: TaskRow) {
  if (task.state !== 'running' || task.joining || task.parentId || !task.maxChildren) return false;
  const [child] = await tx.select({ id: tasks.id }).from(tasks).where(childrenOf(task)).limit(1);
  if (!child) return false;
  const [suspended] = await tx.update(taskAttempts).set({ state: 'suspended', finishedAt: wallTime }).where(and(attemptIdentity(task.id, task.attemptCount), eq(taskAttempts.state, 'running'), sql`${taskAttempts.checkpointAt} is null`)).returning({ number: taskAttempts.number });
  if (!suspended) return false;
  await changeTask(tx, task.id, 'waiting_dependencies', { leaseUntil: null, joining: true });
  await recordTaskEvent(tx, task.id, { kind: 'waiting_dependencies', attemptNumber: task.attemptCount });
  return true;
}

export async function delegatedResults(tx: TaskTransaction, task: TaskRow): Promise<DelegatedResult[]> {
  const children = await tx.select({ id: tasks.id, agentName: tasks.agentName, state: tasks.state, objective: tasks.objective, reply: taskAttempts.reply, failure: taskAttempts.failure, codingId: tasks.codingRepositoryId, candidate: taskAttempts.codingResult, evidence: taskAttempts.codingEvidence })
    .from(tasks).leftJoin(taskAttempts, and(eq(taskAttempts.taskId, tasks.id), eq(taskAttempts.number, tasks.attemptCount)))
    .where(and(childrenOf(task), inArray(tasks.state, terminal))).orderBy(asc(tasks.createdAt), asc(tasks.id)).limit(executionLimits.children);
  return children.flatMap(({ state, reply, codingId, candidate, evidence, ...child }) => {
    if (state !== 'completed' && state !== 'failed' && state !== 'cancelled') return [];
    if (codingId) return [{ ...child, state, objective: '', result: null, coding: codingOutcome(state, candidate, evidence) }];
    return [{ ...child, state, result: state === 'completed' ? reply?.slice(0, executionLimits.contextPerResult) ?? null : null }];
  });
}

export async function priorWork(tx: TaskTransaction, task: TaskRow) {
  const [attempt] = await tx.select({ reply: taskAttempts.reply }).from(taskAttempts).where(and(eq(taskAttempts.taskId, task.id), eq(taskAttempts.state, 'suspended'))).orderBy(desc(taskAttempts.number)).limit(1);
  return attempt?.reply.slice(0, executionLimits.contextPerResult) ?? '';
}

export async function advanceTrees(db: Database) {
  await db.transaction(async (tx) => {
    const [expired] = await tx.select().from(tasks).where(sql`${tasks.parentId} is null and ${tasks.deadlineAt} <= ${wallTime} and ${tasks.state} in ('queued','running','retry_wait','waiting_dependencies','awaiting_approval')`)
      .orderBy(asc(tasks.deadlineAt)).limit(1).for('update', { skipLocked: true });
    if (expired) await cancelTree(tx, expired, true);
  });
  await db.transaction(async (tx) => {
    const [ready] = await tx.select({ id: tasks.id }).from(tasks).where(sql`${tasks.state} = 'waiting_dependencies' and ${tasks.deadlineAt} > ${wallTime}
      and not exists (select 1 from task as child where child.parent_id = ${tasks.id} and child.state not in ('completed','failed','cancelled'))`)
      .orderBy(asc(tasks.createdAt), asc(tasks.id)).limit(1).for('update', { skipLocked: true });
    if (!ready) return;
    await changeTask(tx, ready.id, 'queued', { availableAt: wallTime });
    await recordTaskEvent(tx, ready.id, { kind: 'dependencies_ready' });
  });
}
