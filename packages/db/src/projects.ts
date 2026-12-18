import type { ProjectFields, ProjectScope } from '@overdot/core';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { Database } from './database';
import { conversations, projects, tasks } from './schema';

const projectPageSize = 24;
const recentWorkSize = 8;
const projectIdentity = { id: projects.id };
const teamIds = sql<
  string[]
>`coalesce((select jsonb_agg(pa.agent_id order by pa.coordinator desc, pa.agent_id) from project_agent pa where pa.owner_id=project.owner_id and pa.project_id=project.id),'[]'::jsonb)`;
const projectColumns = {
  members: teamIds,
  ...projectIdentity,
  name: projects.name,
  objective: projects.objective,
  createdAt: projects.createdAt,
};
const ownProject = (ownerId: string, projectId: string) => and(eq(projects.ownerId, ownerId), eq(projects.id, projectId));

export const scopeColumns = (project?: ProjectScope) => ({
  projectId: project?.projectId ?? null,
  includeKnowledge: project?.includeKnowledge ?? false,
});
export const readProjectScope = ({ projectId, includeKnowledge }: ReturnType<typeof scopeColumns>): ProjectScope | null =>
  projectId ? { projectId, includeKnowledge } : null;

export async function projectExists(db: Pick<Database, 'select'>, ownerId: string, projectId: string) {
  const [record] = await db.select(projectIdentity).from(projects).where(ownProject(ownerId, projectId));
  return Boolean(record);
}

export function projectRepository(db: Database, ownerId: string) {
  return {
    async list(before?: string) {
      const earlier = before
        ? sql`(${projects.createdAt}, ${projects.id}) < (
        select created_at, id from project where owner_id = ${ownerId} and id = ${before}
      )`
        : undefined;
      const rows = await db
        .select(projectColumns)
        .from(projects)
        .where(and(eq(projects.ownerId, ownerId), earlier))
        .orderBy(desc(projects.createdAt), desc(projects.id))
        .limit(projectPageSize + 1);
      return {
        projects: rows.slice(0, projectPageSize),
        olderThan: rows.length > projectPageSize ? rows[projectPageSize - 1]?.id : undefined,
      };
    },
    async memberships() {
      return (
        await db.execute<{
          id: string;
          name: string;
          agent: string;
        }>(sql`select p.id,p.name,a.agent_id as agent from project_agent a
        join project p on p.owner_id=a.owner_id and p.id=a.project_id where p.owner_id=${ownerId}
        order by a.coordinator desc,p.name,p.id`)
      ).rows;
    },
    async resume(query: string, day: string | undefined, zone: string) {
      const filtered = !!(query || day);
      return (
        await db.execute<{ id: string; title: string; kind: 'tasks' | 'conversations' | 'projects'; at: string }>(sql`
        select id,title,kind,at from (
          select id,title,'conversations' as kind,updated_at as at from conversation where owner_id=${ownerId}
          union all select id,title,'tasks',coalesce(finished_at,created_at) from task where owner_id=${ownerId}
          union all select id,name,'projects',updated_at from project where owner_id=${ownerId}
        ) as work where true
        ${query ? sql`and strpos(lower(title),lower(${query}))>0` : sql.empty()}
        ${day ? sql`and (at at time zone ${zone})::date=${day}::date` : sql.empty()}
        order by at desc,id desc limit ${filtered ? 40 : 5}`)
      ).rows;
    },
    recent() {
      return db
        .select({ id: projects.id, name: projects.name, members: teamIds })
        .from(projects)
        .where(eq(projects.ownerId, ownerId))
        .orderBy(desc(projects.createdAt), desc(projects.id))
        .limit(4);
    },
    async find(projectId: string) {
      const [row] = await db.select(projectColumns).from(projects).where(ownProject(ownerId, projectId));
      return row;
    },
    async create(values: ProjectFields) {
      const [row] = await db
        .insert(projects)
        .values({ ...values, ownerId })
        .returning(projectIdentity);
      if (!row) throw new Error('Project insertion did not return a row.');
      return row;
    },
    async update(projectId: string, values: ProjectFields) {
      const [row] = await db
        .update(projects)
        .set({ ...values, updatedAt: sql`now()` })
        .where(ownProject(ownerId, projectId))
        .returning(projectIdentity);
      return row;
    },
    async recentWork(projectId: string, chat?: string, job?: string) {
      const [threads, jobs] = await Promise.all([
        db
          .select({ id: conversations.id, title: conversations.title })
          .from(conversations)
          .where(
            and(
              eq(conversations.ownerId, ownerId),
              eq(conversations.projectId, projectId),
              chat
                ? sql`(strpos(lower(${conversations.title}), lower(${chat}))>0 or exists(
 select 1 from conversation_turn ct where ct.conversation_id=${conversations.id} and strpos(lower(ct.prompt||' '||ct.reply), lower(${chat}))>0
 ))`
                : undefined,
            ),
          )
          .orderBy(desc(conversations.updatedAt), desc(conversations.id))
          .limit(chat === undefined ? recentWorkSize : 80),
        db
          .select({ id: tasks.id, title: tasks.title, state: tasks.state })
          .from(tasks)
          .where(
            and(
              eq(tasks.ownerId, ownerId),
              eq(tasks.projectId, projectId),
              job ? sql`strpos(lower(${tasks.objective}), lower(${job}))>0` : undefined,
            ),
          )
          .orderBy(desc(tasks.createdAt), desc(tasks.id))
          .limit(job === undefined ? recentWorkSize : 80),
      ]);
      return { threads, jobs };
    },
  };
}
