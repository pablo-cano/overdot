import { collaborationSchema, type Collaboration, type Collaborator } from '@overdot/core';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { activeCodingProfile } from './coding';
import type { Database } from './database';
import { agentCollaborators, agents, tasks } from './schema';
import { wallTime, type TaskRow, type TaskTransaction } from './task-storage';

const owned = (ownerId: string, agentId: string) => and(eq(agents.ownerId, ownerId), eq(agents.id, agentId));
const edges = (ownerId: string, agentId: string) => and(eq(agentCollaborators.ownerId, ownerId), eq(agentCollaborators.agentId, agentId));

export async function collaboratorIds(db: Database | TaskTransaction, ownerId: string, agentId: string) {
  const rows = await db.select({ id: agentCollaborators.collaboratorId }).from(agentCollaborators).where(edges(ownerId, agentId)).orderBy(asc(agentCollaborators.collaboratorId));
  return rows.map(({ id }) => id);
}

export function collaborationRepository(db: Database, ownerId: string) {
  return {
    async get(agentId: string): Promise<Collaboration | undefined> {
      const [agent] = await db.select({ acceptDelegation: agents.acceptDelegation, knowledgeAccess: agents.knowledgeAccess, maxChildren: agents.maxChildren, toolLimit: agents.toolLimit })
        .from(agents).where(owned(ownerId, agentId));
      return agent && { ...agent, collaborators: await collaboratorIds(db, ownerId, agentId) };
    },
    async save(agentId: string, configuration: Collaboration) {
      const input = collaborationSchema.safeParse(configuration);
      if (!input.success || input.data.collaborators.includes(agentId) || (input.data.maxChildren > 0 && !input.data.collaborators.length)) return 'invalid';
      const { collaborators, ...settings } = input.data;
      return db.transaction(async (tx) => {
        const [agent] = await tx.select({ id: agents.id }).from(agents).where(owned(ownerId, agentId)).for('update');
        if (!agent) return 'notFound';
        const available = collaborators.length ? await tx.select({ id: agents.id }).from(agents)
          .where(and(eq(agents.ownerId, ownerId), inArray(agents.id, collaborators), eq(agents.acceptDelegation, true))) : [];
        if (available.length !== collaborators.length) return 'notFound';
        await tx.update(agents).set(settings).where(owned(ownerId, agentId));
        await tx.delete(agentCollaborators).where(edges(ownerId, agentId));
        if (collaborators.length) await tx.insert(agentCollaborators).values(collaborators.map((collaboratorId) => ({ ownerId, agentId, collaboratorId })));
        return 'saved';
      });
    },
  };
}

export async function availableCollaborators(tx: TaskTransaction, task: TaskRow): Promise<Collaborator[]> {
  if (!task.maxChildren || task.parentId || task.joining || !task.collaborators.length) return [];
  const candidates = await tx.select({ id: agents.id, name: agents.name, description: agents.description, knowledgeAccess: agents.knowledgeAccess, provider: agents.provider }).from(agentCollaborators)
    .innerJoin(agents, and(eq(agents.ownerId, task.ownerId), eq(agents.id, agentCollaborators.collaboratorId)))
    .where(and(edges(task.ownerId, task.agentId), inArray(agents.id, task.collaborators), eq(agents.acceptDelegation, true),
      task.provider === 'deterministic' ? eq(agents.provider, 'deterministic') : undefined)).orderBy(asc(agents.id));
  if (!task.codingConsentId) return candidates;
  const chosen = candidates.find(({ id }) => id === task.codingConsentAgentId);
  if (!chosen) return candidates;
  const profile = await activeCodingProfile(tx, task.ownerId, chosen.id, task.codingConsentId);
  const ordinary = candidates.filter(({ id }) => id !== chosen.id);
  if (!profile || ((chosen.provider === 'deterministic' || profile.budget.requireVerification) && !profile.plan)) return ordinary;
  return [{ ...chosen, knowledgeAccess: false, coding: { revision: profile.revision, mode: chosen.provider === 'deterministic' ? 'fixture' : 'live' } }, ...ordinary];
}

export async function childScope(tx: TaskTransaction, task: TaskRow) {
  if (!task.parentId) return undefined;
  const [parent] = await tx.select().from(tasks).where(and(eq(tasks.ownerId, task.ownerId), eq(tasks.id, task.parentId), sql`${tasks.deadlineAt} > ${wallTime}`));
  if (!parent || parent.parentId || !parent.collaborators.includes(task.agentId) || parent.projectId !== task.projectId || !['running', 'waiting_dependencies'].includes(parent.state)) return null;
  if (task.codingBudget && (parent.codingConsentId !== task.codingRepositoryId || parent.codingConsentAgentId !== task.agentId || parent.includeRepositoryKnowledge !== task.includeRepositoryKnowledge)) return null;
  const members = await tx.select().from(agents).where(and(eq(agents.ownerId, task.ownerId), inArray(agents.id, [task.agentId, parent.agentId]))).orderBy(asc(agents.id)).for('share');
  const source = members.find(({ id }) => id === parent.agentId);
  const worker = members.find(({ id }) => id === task.agentId);
  if (!source?.maxChildren || !worker?.acceptDelegation || (task.codingBudget && (task.toolLimit > worker.toolLimit || task.toolLimit > source.toolLimit))) return null;
  const [binding] = await tx.select({ id: agentCollaborators.collaboratorId }).from(agentCollaborators)
    .where(and(edges(task.ownerId, parent.agentId), eq(agentCollaborators.collaboratorId, task.agentId))).for('share');
  if (!binding) return null;
  return { parent, knowledgeAccess: source.knowledgeAccess && worker.knowledgeAccess };
}

export async function agentAllowsKnowledge(db: Database | TaskTransaction, ownerId: string, agentId: string) {
  const [agent] = await db.select({ allows: agents.knowledgeAccess }).from(agents).where(owned(ownerId, agentId));
  return agent?.allows === true;
}
