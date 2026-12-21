import { reserveRequest } from './budgets';
import { codingProvider, permitsModel, usageSchema, type ModelUsage, type OpenAIModel } from '@overdot/core';
import { gatewayLimits, liveProbeCaps, scriptedCodingModel } from '@overdot/core/coding';
import { and, desc, eq, sql } from 'drizzle-orm';
import { childScope } from './agent-collaboration';
import { pinnedCodingAllowed } from './coding';
import type { Database } from './database';
import { effectiveOpenAIModels } from './model-control';
import { codingRequests, taskAttempts } from './schema';
import { attemptIdentity, wallTime, type TaskRow, type TaskTransaction } from './task-storage';

export async function canUseCodingGateway(tx: TaskTransaction, task: TaskRow, fallback: readonly OpenAIModel[]) {
  return codingProvider(task.provider) && task.state === 'running' && await childScope(tx, task) !== null && !!await pinnedCodingAllowed(tx, task) &&
    permitsModel(task, task.provider === 'openai' ? await effectiveOpenAIModels(tx, task.ownerId, fallback) : []);
}

export async function reserveCoding(tx: TaskTransaction, task: TaskRow, sequence: number, model: string, reserved: number, fallback: readonly OpenAIModel[]) {
  const budget = task.codingBudget;
  if (!budget || task.state !== 'running' || !Number.isSafeInteger(reserved) || reserved <= budget.outputTokens || !Number.isInteger(sequence) || sequence < 1 || sequence > budget.requests ||
    model !== (task.provider === 'openai' ? task.model : scriptedCodingModel) || !await canUseCodingGateway(tx, task, fallback)) return false;
  const [attempt] = await tx.select({ startedAt: taskAttempts.startedAt }).from(taskAttempts).where(and(attemptIdentity(task.id, task.attemptCount),
    sql`${taskAttempts.dispatchedAt} is not null and ${taskAttempts.checkpointAt} is null and ${taskAttempts.startedAt} + (${task.provider === 'openai' ? liveProbeCaps.durationMs : gatewayLimits.durationMs} * interval '1 millisecond') > ${wallTime}`));
  if (!attempt) return false;
  const byAttempt = and(eq(codingRequests.taskId, task.id), eq(codingRequests.attempt, task.attemptCount));
  const entries = await tx.select().from(codingRequests).where(byAttempt).orderBy(desc(codingRequests.sequence));
  if (entries.length + 1 !== sequence || entries.some(({ state }) => state !== 'reported') || entries.reduce((sum, item) => sum + item.reserved, reserved) > budget.tokenBudget) return false;
  if (entries[0]) {
    const [prior] = await tx.select({ admitted: sql<boolean>`${codingRequests.startedAt} + interval '100 milliseconds' <= ${wallTime}` }).from(codingRequests)
      .where(and(byAttempt, eq(codingRequests.sequence, sequence - 1)));
    if (!prior?.admitted) return false;
  }
  if(task.provider!=='deterministic'&&!await reserveRequest(tx,task))return false;
  await tx.insert(codingRequests).values({ taskId: task.id, attempt: task.attemptCount, sequence, reserved, state: 'dispatched', startedAt: wallTime });
  return true;
}

export async function settleCodingRequest(db: Database, claim: { id: string; number: number }, sequence: number, state: 'reported' | 'uncertain' | 'rejected', usage?: ModelUsage) {
  const observed = usage && usageSchema.parse(usage);
  await db.update(codingRequests).set({ state, usage: observed ?? null, finishedAt: wallTime }).where(and(eq(codingRequests.taskId, claim.id), eq(codingRequests.attempt, claim.number),
    eq(codingRequests.sequence, sequence), eq(codingRequests.state, 'dispatched')));
}
