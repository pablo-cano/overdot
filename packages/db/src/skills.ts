import { reviseSkillSchema, saveSkillAssignmentsSchema, skillDefinitionSchema, skillLimits, type SkillAssignment, type SkillRevision } from '@overdot/core';
import { and, desc, eq, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Database } from './database';
import { agents, agentSkills, skillRevisions, workspaceSkills, workspaces } from './schema';
import { lockWorkspaceManager } from './workspace-authority';

const revisionFields = { skillId: skillRevisions.skillId, revision: skillRevisions.revision, name: skillRevisions.name, instructions: skillRevisions.instructions };
const ownSkill = (ownerId: string, id: string) => and(eq(workspaceSkills.ownerId, ownerId), eq(workspaceSkills.id, id));
const active=sql`exists(select from workspace_skill w where w.owner_id=${skillRevisions.ownerId} and w.id=${skillRevisions.skillId} and not w.archived)`;
const ownRevisions = (ownerId: string, id: string) => and(eq(skillRevisions.ownerId, ownerId), eq(skillRevisions.skillId, id));

const skillSnapshot = <T>(onlyEnabled: boolean) => sql<T[]>`coalesce((
  select jsonb_agg(jsonb_build_object('skillId', a.skill_id, 'revision', a.revision, 'name', r.name, 'instructions', r.instructions
    ${onlyEnabled ? sql.empty() : sql`, 'enabled', a.enabled`}) order by a.position)
  from ${agentSkills} as a join ${skillRevisions} as r using (owner_id, skill_id, revision)
  where a.owner_id = ${agents}.owner_id and a.agent_id = ${agents}.id ${onlyEnabled ? sql`and a.enabled` : sql.empty()}
), '[]'::jsonb)`;

export const assignedAgentSkills = skillSnapshot<SkillAssignment>(false);
export const admittedAgentInstructions = { instructions: agents.instructions, skills: skillSnapshot<SkillRevision>(true) };

export function skillRepository(db: Pick<Database,'selectDistinctOn'|'transaction'>, ownerId: string) {
  return {
    list: () => db.selectDistinctOn([skillRevisions.skillId], revisionFields).from(skillRevisions)
      .where(and(eq(skillRevisions.ownerId, ownerId),active)).orderBy(skillRevisions.skillId, desc(skillRevisions.revision)).limit(skillLimits.catalog),
    async create(actorId: string, values: z.infer<typeof skillDefinitionSchema>) {
      const form = skillDefinitionSchema.safeParse(values);
      if (!form.success) return 'invalid';
      return db.transaction(async (tx) => {
        if (!await lockWorkspaceManager(tx, ownerId, actorId)) return 'forbidden';
        const [workspace] = await tx.select({ id: workspaces.ownerId }).from(workspaces).where(eq(workspaces.ownerId, ownerId)).for('no key update');
        if (!workspace) return 'notFound';
        if (await tx.$count(workspaceSkills, eq(workspaceSkills.ownerId, ownerId)) >= skillLimits.catalog) return 'invalid';
        const [skill] = await tx.insert(workspaceSkills).values({ ownerId }).returning({ id: workspaceSkills.id });
        const [created] = await tx.insert(skillRevisions).values({ ...form.data, ownerId, skillId: skill!.id, revision: 1 }).returning(revisionFields);
        return created!;
      });
    },
    async revise(actorId: string, id: string, values: z.infer<typeof reviseSkillSchema>) {
      const form = reviseSkillSchema.safeParse(values);
      if (!form.success) return 'invalid';
      return db.transaction(async (tx) => {
        if (!await lockWorkspaceManager(tx, ownerId, actorId)) return 'forbidden';
        const [skill] = await tx.select({ id: workspaceSkills.id }).from(workspaceSkills).where(ownSkill(ownerId, id)).for('no key update');
        if (!skill) return 'notFound';
        const [latest] = await tx.select(revisionFields).from(skillRevisions).where(ownRevisions(ownerId, id)).orderBy(desc(skillRevisions.revision)).limit(1);
        const { expectedRevision, ...fields } = form.data;
        if (latest?.revision !== expectedRevision) return 'revisionConflict';
        const [saved] = await tx.insert(skillRevisions).values({ ...fields, ownerId, skillId: id, revision: expectedRevision + 1 }).returning(revisionFields);
        return saved!;
      });
    },
    async assign(actorId: string, agentId: string, values: z.infer<typeof saveSkillAssignmentsSchema>) {
      const form = saveSkillAssignmentsSchema.safeParse(values);
      if (!form.success) return 'invalid';
      const { assignments, expectedVersion } = form.data;
      return db.transaction(async (tx) => {
        if (!await lockWorkspaceManager(tx, ownerId, actorId)) return 'forbidden';
        await tx.execute(sql`select 1 from workspace where owner_id=${ownerId} for no key update`);
        const ownAgent = and(eq(agents.ownerId, ownerId), eq(agents.id, agentId));
        const [agent] = await tx.select({ version: agents.skillAssignmentsVersion }).from(agents).where(ownAgent).for('no key update');
        if (!agent) return 'notFound';
        if (agent.version !== expectedVersion) return 'revisionConflict';
        if (assignments.length) {
          const matches = or(...assignments.map(({ skillId, revision }) => and(eq(skillRevisions.skillId, skillId), eq(skillRevisions.revision, revision))));
          const count = await tx.$count(skillRevisions, and(eq(skillRevisions.ownerId, ownerId),active, matches));
          if (count !== assignments.length) return 'notFound';
        }
        await tx.delete(agentSkills).where(and(eq(agentSkills.ownerId, ownerId), eq(agentSkills.agentId, agentId)));
        if (assignments.length) await tx.insert(agentSkills).values(assignments.map((pin, position) => ({ ...pin, ownerId, agentId, position })));
        const version = agent.version + 1;
        await tx.update(agents).set({ skillAssignmentsVersion: version }).where(ownAgent);
        return { version };
      });
    },
  };
}
