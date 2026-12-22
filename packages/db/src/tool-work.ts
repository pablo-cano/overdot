import { freshSources } from './knowledge';
import { createHash, randomUUID } from 'node:crypto';
import { connectionOffersTool, preferredToolConnection, protectedTool, toolArgumentsSchema, type ControlledTool, type IntegrationAction, type TaskState, type ToolArguments, type ToolJobRequest, type ToolWorkSnapshot } from '@overdot/core';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { childScope } from './agent-collaboration';
import { checkApprovalBinding } from './approval-boundary';
import type { Database } from './database';
import { agents, agentToolGrants, mcpConnections, tasks, toolWork } from './schema';
import { changeTask, recordTaskEvent, taskIdentity, wallTime, type TaskRow, type TaskTransaction } from './task-storage';
import { lockWorkspaceManager, workspaceActorAllowed } from './workspace-authority';

const scope = (ownerId: string, id: string) => and(eq(mcpConnections.ownerId, ownerId), eq(mcpConnections.id, id));
const ownTask = (ownerId: string, id: string) => and(eq(tasks.ownerId, ownerId), eq(tasks.id, id));
const actionIdentity = (taskId: string) => eq(toolWork.taskId, taskId);
export const fingerprintFor = (ownerId: string, taskId: string, agentId: string, connectionId: string, tool: ControlledTool, parameters: ToolArguments) =>
  createHash('sha256').update(JSON.stringify(['overdot-tool-action-v1', ownerId, taskId, agentId, connectionId, tool, parameters.code])).digest('hex');

export const toolWorkSnapshot = (row: typeof toolWork.$inferSelect): ToolWorkSnapshot => ({
  tool: row.tool, parameters: row.parameters, fingerprint: row.fingerprint, state: row.state, result: row.result,
  createdAt: row.createdAt.toISOString(), proposedByAttempt: row.proposedByAttempt, decidedBy: row.decidedActorId ?? row.decidedBy,
  expiresAt: row.expiresAt?.toISOString() ?? null, decidedAt: row.decidedAt?.toISOString() ?? null, executedAt: row.executedAt?.toISOString() ?? null,
});

export function integrationRepository(db: Database, ownerId: string) {
  return {
    async inventory(agentId?: string) {
      const [connections, grants] = await Promise.all([
        db.select().from(mcpConnections).where(eq(mcpConnections.ownerId, ownerId)).orderBy(asc(mcpConnections.name), asc(mcpConnections.id)),
        db.select().from(agentToolGrants).where(and(eq(agentToolGrants.ownerId, ownerId), agentId ? eq(agentToolGrants.agentId, agentId) : undefined)),
      ]);
      return { connections, grants };
    },
    async change(input: IntegrationAction, actorId?: string) {
      return db.transaction(async (tx) => {
        if (actorId && !await lockWorkspaceManager(tx, ownerId, actorId)) return 'forbidden';
        if (input.action === 'create') {
          await tx.insert(mcpConnections).values({ ownerId, name: input.name });
          return 'saved';
        }
        const [connection] = await tx.select().from(mcpConnections).where(scope(ownerId, input.id)).for('update');
        if (!connection) return 'notFound';
        if (input.action === 'policy') {
          await tx.update(mcpConnections).set({ name: input.name, enabled: input.enabled, tools: [...new Set(input.tools)], revision: connection.revision + 1 }).where(scope(ownerId, input.id));
        } else if (input.action === 'discover') {
          await tx.update(mcpConnections).set({ discoverState: 'pending', revision: connection.revision + 1 }).where(scope(ownerId, input.id));
        } else {
          const [agent] = await tx.select({ id: agents.id }).from(agents).where(and(eq(agents.ownerId, ownerId), eq(agents.id, input.agentId)));
          if (!agent) return 'notFound';
          if (input.allowed) {
            if (!connectionOffersTool(connection, input.tool)) return 'forbidden';
            await tx.insert(agentToolGrants).values({ ownerId, agentId: agent.id, connectionId: connection.id, tool: input.tool }).onConflictDoNothing();
          } else await tx.delete(agentToolGrants).where(and(eq(agentToolGrants.ownerId, ownerId), eq(agentToolGrants.agentId, agent.id), eq(agentToolGrants.connectionId, connection.id), eq(agentToolGrants.tool, input.tool)));
        }
        return 'saved';
      });
    },
  };
}

export function integrationDiscovery(db: Database) {
  return {
    async pending() {
      const [row] = await db.select({ id: mcpConnections.id, revision: mcpConnections.revision }).from(mcpConnections)
        .where(eq(mcpConnections.discoverState, 'pending')).orderBy(asc(mcpConnections.id)).limit(1);
      return row;
    },
    async publish(id: string, revision: number, success: boolean) {
      await db.update(mcpConnections).set({ discoverState: success ? 'ready' : 'failed' })
        .where(and(eq(mcpConnections.id, id), eq(mcpConnections.revision, revision), eq(mcpConnections.discoverState, 'pending')));
    },
  };
}

async function existingWork(tx: TaskTransaction, ownerId: string, input: ToolJobRequest) {
  const [existing] = await tx.select({ id: tasks.id, state: tasks.state, fingerprint: toolWork.fingerprint })
    .from(tasks).leftJoin(toolWork, eq(toolWork.taskId, tasks.id)).where(and(eq(tasks.ownerId, ownerId), eq(tasks.requestId, input.requestId)));
  if (!existing) return undefined;
  return existing.fingerprint === fingerprintFor(ownerId, existing.id, input.agentId, input.connectionId, input.tool, input.parameters)
    ? { id: existing.id, state: existing.state } : 'idempotencyConflict' as const;
}

export function toolWorkRepository(db: Database, ownerId: string) {
  return {
    async submit(input: ToolJobRequest) {
      return db.transaction(async (tx) => {
        const existing = await existingWork(tx, ownerId, input);
        if (existing) return existing;
        const [connection] = await tx.select().from(mcpConnections).where(scope(ownerId, input.connectionId)).for('share');
        if (!connection) return 'notFound';
        const [grant] = await tx.select({ name: agents.name, toolLimit: agents.toolLimit }).from(agentToolGrants).innerJoin(agents, and(eq(agents.id, agentToolGrants.agentId), eq(agents.ownerId, ownerId)))
          .where(and(eq(agentToolGrants.ownerId, ownerId), eq(agentToolGrants.connectionId, input.connectionId), eq(agentToolGrants.agentId, input.agentId), eq(agentToolGrants.tool, input.tool)));
        if (!grant || !connectionOffersTool(connection, input.tool)) return 'forbidden';
        const protectedAction = protectedTool(input.tool);
        const id = randomUUID();
        const state: TaskState = protectedAction ? 'awaiting_approval' : 'queued';
        const [row] = await tx.insert(tasks).values({ id, ownerId, agentId: input.agentId, agentName: grant.name, requestId: input.requestId, provider: 'deterministic', instructions: '', locale: 'en',
          title: `${input.tool} · ${input.parameters.code}`, objective: input.parameters.code, state, toolLimit: grant.toolLimit,
        }).onConflictDoNothing({ target: [tasks.ownerId, tasks.requestId] }).returning(taskIdentity);
        if (!row) return await existingWork(tx, ownerId, input) ?? 'idempotencyConflict';
        await tx.insert(toolWork).values({ taskId: row.id, ownerId, connectionId: input.connectionId, tool: input.tool, parameters: input.parameters,
          state: protectedAction ? 'pending' : 'not_required', expiresAt: protectedAction ? sql`${wallTime} + interval '30 minutes'` : null,
          fingerprint: fingerprintFor(ownerId, id, input.agentId, input.connectionId, input.tool, input.parameters),
        });
        await recordTaskEvent(tx, row.id, { kind: protectedAction ? 'approval_requested' : 'queued' });
        return row;
      });
    },
    async list(taskId?:string) {
      const rows = await db.select({ work: toolWork, task: { id: tasks.id, taskState: tasks.state, agentName: tasks.agentName, objective: tasks.objective } }).from(toolWork)
        .innerJoin(tasks, eq(tasks.id, toolWork.taskId)).where(and(eq(toolWork.ownerId, ownerId), eq(toolWork.tool, 'stage_review'),taskId?eq(toolWork.taskId,taskId):undefined))
        .orderBy(sql`(${toolWork.state} = 'pending') desc`, desc(toolWork.createdAt), desc(toolWork.taskId)).limit(30);
      return rows.map(({ work, task }) => ({ ...toolWorkSnapshot(work), ...task }));
    },
    async decide(taskId: string, expected: string, approve: boolean, actorId = ownerId) {
      return db.transaction(async (tx) => {
        if (!await lockWorkspaceManager(tx, ownerId, actorId)) return 'forbidden';
        const [task] = await tx.select().from(tasks).where(ownTask(ownerId, taskId)).for('update');
        if (!task) return 'notFound';
        const [result] = await tx.select({ action: toolWork, expired: sql<boolean>`${toolWork.expiresAt} <= ${wallTime}` }).from(toolWork).where(actionIdentity(taskId));
        if (!result) return 'notFound';
        const { action, expired } = result;
        if (task.state !== 'awaiting_approval' || action.state !== 'pending') return 'busy';
        const parameters = toolArgumentsSchema.safeParse(action.parameters);
        if (!parameters.success) return 'invalid';
        const binding = checkApprovalBinding(expected, action.fingerprint, fingerprintFor(ownerId, taskId, task.agentId, action.connectionId, action.tool, parameters.data), expired);
        if (binding === 'invalid') return 'invalid';
        if (binding === 'expired') { await expirePending(tx, taskId); return 'busy'; }
        if (approve && !await workspaceActorAllowed(tx, ownerId, task.initiatorId)) return 'forbidden';
        if(approve && !await freshSources(tx,ownerId,taskId))return 'busy';
        if (approve && !await allowsScopedTool(tx, task, action.connectionId, action.tool)) return 'forbidden';
        await tx.update(toolWork).set({ state: approve ? 'approved' : 'rejected', decidedBy: ownerId, decidedActorId: actorId === ownerId ? null : actorId, decidedAt: wallTime }).where(actionIdentity(taskId));
        await changeTask(tx, taskId, approve ? 'queued' : 'cancelled', { finishedAt: approve ? null : wallTime, availableAt: wallTime });
        await recordTaskEvent(tx, taskId, { kind: approve ? 'approval_granted' : 'approval_rejected' });
        return 'saved';
      });
    },
  };
}

async function expirePending(tx: TaskTransaction, taskId: string) {
  await tx.update(toolWork).set({ state: 'expired', decidedAt: wallTime }).where(actionIdentity(taskId));
  await changeTask(tx, taskId, 'cancelled', { finishedAt: wallTime });
  await recordTaskEvent(tx, taskId, { kind: 'approval_expired' });
}

export async function expireApprovals(db: Database) {
  return db.transaction(async (tx) => {
    const expired = await tx.select({ id: tasks.id }).from(tasks).innerJoin(toolWork, eq(toolWork.taskId, tasks.id))
      .where(and(eq(tasks.state, 'awaiting_approval'), eq(toolWork.state, 'pending'), sql`${toolWork.expiresAt} <= ${wallTime}`)).limit(8).for('update', { of: tasks, skipLocked: true });
    for (const { id } of expired) await expirePending(tx, id);
    return expired.length;
  });
}

export async function snapshotToolConnection(tx: TaskTransaction, ownerId: string, agentId: string, tool: ControlledTool) {
  const rows = await tx.select({ id: mcpConnections.id, tools: mcpConnections.tools }).from(agentToolGrants)
    .innerJoin(mcpConnections, and(eq(agentToolGrants.connectionId, mcpConnections.id), eq(mcpConnections.ownerId, ownerId)))
    .where(and(eq(agentToolGrants.ownerId, ownerId), eq(agentToolGrants.agentId, agentId), eq(agentToolGrants.tool, tool), eq(mcpConnections.enabled, true), eq(mcpConnections.discoverState, 'ready')));
  return preferredToolConnection(rows.filter(({ tools }) => tools.includes(tool)));
}

async function stillAssigned(tx: TaskTransaction, ownerId: string, agentId: string, connectionId: string, tool: ControlledTool) {
  const [row] = await tx.select({ agentId: agentToolGrants.agentId }).from(agentToolGrants)
    .where(and(eq(agentToolGrants.ownerId, ownerId), eq(agentToolGrants.agentId, agentId), eq(agentToolGrants.connectionId, connectionId), eq(agentToolGrants.tool, tool))).for('share');
  return Boolean(row);
}

export async function connectionAllows(tx: TaskTransaction, ownerId: string, agentId: string, connectionId: string, tool: ControlledTool) {
  const [connection] = await tx.select().from(mcpConnections).where(scope(ownerId, connectionId)).for('share');
  return !!connection && connectionOffersTool(connection, tool) && await stillAssigned(tx, ownerId, agentId, connectionId, tool);
}

export async function allowsScopedTool(tx: TaskTransaction, task: TaskRow, connection: string, tool: ControlledTool) {
  const scope = await childScope(tx, task);
  if (scope === null) return false;
  if (scope) {
    const source = tool === 'read_catalog' ? scope.parent.catalogConnection : scope.parent.reviewConnection;
    if (source !== connection || !await connectionAllows(tx, task.ownerId, scope.parent.agentId, connection, tool)) return false;
  }
  return connectionAllows(tx, task.ownerId, task.agentId, connection, tool);
}

export async function authorizedTool(tx: TaskTransaction, task: typeof tasks.$inferSelect) {
  const [result] = await tx.select({ work: toolWork, connection: mcpConnections, validUntil: sql<boolean>`${toolWork.expiresAt} > ${wallTime}` })
    .from(toolWork).innerJoin(mcpConnections, and(eq(mcpConnections.id, toolWork.connectionId), eq(mcpConnections.ownerId, task.ownerId)))
    .where(actionIdentity(task.id));
  if (!result) return undefined;
  const { work, connection, validUntil } = result;
  const parameters = toolArgumentsSchema.safeParse(work.parameters);
  if (!parameters.success || !connectionOffersTool(connection, work.tool) || work.executedAt ||
    work.fingerprint !== fingerprintFor(task.ownerId, task.id, task.agentId, connection.id, work.tool, parameters.data) ||
    (protectedTool(work.tool) ? work.state !== 'approved' || !validUntil : work.state !== 'not_required') ||
    !await allowsScopedTool(tx, task, connection.id, work.tool)) return null;
  if (protectedTool(work.tool) && (work.decidedBy !== task.ownerId ||
    !await lockWorkspaceManager(tx, task.ownerId, work.decidedActorId ?? task.ownerId))) return null;
  return { ...work, parameters: parameters.data };
}