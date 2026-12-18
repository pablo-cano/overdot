import { isTaskCancellable, type TaskState } from '@overdot/core';
import { and, asc, eq, sql, type SQL } from 'drizzle-orm';
import type { Database } from './database';
import { taskAttempts, taskEvents, tasks, toolWork } from './schema';

export type TaskTransaction = Parameters<Parameters<Database['transaction']>[0]>[0];
export type TaskRow = typeof tasks.$inferSelect;

export const taskIdentity = { id: tasks.id, state: tasks.state };
export const wallTime = sql`clock_timestamp()`;

export function taskTitle(objective: string) {
  const characters = Array.from(objective.replace(/\s+/gu, ' '));
  return characters.length <= 78 ? characters.join('') : `${characters.slice(0, 77).join('')}…`;
}

export function attemptIdentity(taskId: string, attemptNumber: number) {
  return and(eq(taskAttempts.taskId, taskId), eq(taskAttempts.number, attemptNumber));
}

export async function recordTaskEvent(tx: TaskTransaction, taskId: string, event: Omit<typeof taskEvents.$inferInsert, 'id' | 'taskId' | 'createdAt'>) {
  await tx.insert(taskEvents).values({ ...event, taskId, createdAt: wallTime });
}

export async function changeTask(tx: TaskTransaction, id: string, state: TaskState, changes: {
  attemptCount?: number;
  availableAt?: SQL;
  leaseUntil?: SQL | null;
  finishedAt?: SQL | null;
  joining?: boolean;
} = {}) {
  await tx.update(tasks).set({ state, ...changes }).where(eq(tasks.id, id));
}

export async function cancelTree(tx: TaskTransaction, root: TaskRow, expired = false) {
  async function cancel(task: TaskRow): Promise<TaskState> {
    if (!isTaskCancellable(task.state)) return task.state;
    if (task.state === 'running') {
      const [action] = await tx.select({ executedAt: toolWork.executedAt }).from(toolWork).where(eq(toolWork.taskId, task.id));
      if (action?.executedAt) return task.state;
      await changeTask(tx, task.id, 'cancel_requested');
      await recordTaskEvent(tx, task.id, { kind: 'cancel_requested', attemptNumber: task.attemptCount });
      return 'cancel_requested';
    }
    await tx.update(toolWork).set({ state: 'cancelled', decidedAt: wallTime }).where(and(eq(toolWork.taskId, task.id), eq(toolWork.state, 'pending')));
    await changeTask(tx, task.id, 'cancelled', { finishedAt: wallTime });
    await recordTaskEvent(tx, task.id, { kind: 'cancelled' });
    return 'cancelled';
  }
  if (!isTaskCancellable(root.state)) return root.state;
  if (expired) await recordTaskEvent(tx, root.id, { kind: 'execution_expired' });
  const state = await cancel(root);
  if (!root.parentId && root.maxChildren) {
    const children = await tx.select().from(tasks).where(and(eq(tasks.ownerId, root.ownerId), eq(tasks.parentId, root.id))).orderBy(asc(tasks.id)).for('update');
    for (const child of children) await cancel(child);
  }
  return state;
}

export async function consumeTool(tx: TaskTransaction, task: TaskRow) {
  const [row] = await tx.update(tasks).set({ toolUses: sql`${tasks.toolUses} + 1` }).where(and(eq(tasks.id, task.id), sql`${tasks.toolUses} < ${tasks.toolLimit}`)).returning({ id: tasks.id });
  return Boolean(row);
}
