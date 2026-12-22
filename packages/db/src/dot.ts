import { and, eq, sql } from 'drizzle-orm';
import type { Database } from './database';
import { lockWorkspaceManager } from './workspace-authority';
import { agents } from './schema';
import type { AgentAppearance } from '@overdot/core/appearance';

export async function accountView(db: Database, actor: string, simple?: boolean) {
  if (simple !== undefined) {
    await db.execute(sql`insert into account_view(actor_id,simple) values (${actor},${simple})
      on conflict (actor_id) do update set simple=excluded.simple`);
    return simple;
  }
  const {
    rows: [view],
  } = await db.execute<{ simple: boolean }>(sql`select simple from account_view where actor_id=${actor}`);
  if (view) return view.simple;
  const start = process.env.OVERDOT_SIMPLE_FROM;
  const enabled = start && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/u.test(start) && Number.isFinite(Date.parse(start));
  const {
    rows: [created],
  } = await db.execute<{ simple: boolean }>(sql`insert into account_view(actor_id,simple)
    select id, ${enabled ? sql`created_at >= ${start}::timestamptz` : sql`false`} from "user" where id=${actor}
    on conflict (actor_id) do update set actor_id=excluded.actor_id returning simple`);
  return created?.simple ?? false;
}

export async function personalizeDot(
  db: Database,
  owner: string,
  actor: string,
  agentId: string,
  name: string | null,
  appearance: AgentAppearance,
) {
  return db.transaction(async (tx) => {
    if (!(await lockWorkspaceManager(tx, owner, actor))) return false;
    const updated = await tx
      .update(agents)
      .set({ name, appearance })
      .where(and(eq(agents.id, agentId), eq(agents.ownerId, owner)))
      .returning({ id: agents.id });
    return !!updated.length;
  });
}

export async function dotThreads(
  db: Database,
  owner: string,
  options: { agentId?: string; query?: string; before?: string },
) {
  const { agentId, query, before } = options;
  const summary = !agentId && !query;
  const result = await db.execute<{ id: string; agentId: string; title: string; at: string; preview: string }>(sql`
    with matches as (
      select ${summary ? sql`distinct on (c.agent_id)` : sql``} c.id,c.title,c.agent_id,c.updated_at from conversation c
      where c.owner_id=${owner}
      ${agentId ? sql`and c.agent_id=${agentId}` : sql``}
      ${
        query
          ? sql`and (strpos(lower(c.title),lower(${query}))>0 or exists (
        select 1 from conversation_turn t where t.conversation_id=c.id
        and (strpos(lower(t.prompt),lower(${query}))>0 or strpos(lower(coalesce(t.reply,'')),lower(${query}))>0)))`
          : sql``
      }
      ${before && !summary ? sql`and (c.updated_at,c.id)<(select b.updated_at,b.id from conversation b where b.id=${before} and b.owner_id=${owner})` : sql``}
      order by ${summary ? sql`c.agent_id,` : sql``} c.updated_at desc,c.id desc ${summary ? sql`` : sql`limit 31`}
    )
    select c.id,c.title,c.agent_id as "agentId",c.updated_at as "at",
      coalesce((select left(coalesce(nullif(t.reply,''),t.prompt),100) from conversation_turn t
        where t.conversation_id=c.id order by t.created_at desc,t.id desc limit 1),c.title) as preview
    from matches c order by c.updated_at desc,c.id desc`);
  const page = summary ? result.rows : result.rows.slice(0, 30);
  return {
    items: page.map((row) => ({ ...row, at: new Date(row.at).toISOString() })),
    next: !summary && result.rows.length > 30 ? page.at(-1)?.id : null,
  };
}

export async function dotDecisions(db: Database, owner: string, personal: boolean) {
  const result = await db.execute<{
    kind: 'approval' | 'publication' | 'flow';
    id: string;
    agentId: string;
    title: string;
  }>(sql`
    select 'approval' as kind,t.id,t.agent_id as "agentId",left(t.objective,120) as title
    from tool_work a join task t on t.owner_id=a.owner_id and t.id=a.task_id
    where a.owner_id=${owner} and a.tool='stage_review' and a.state='pending' and t.state='awaiting_approval' and a.expires_at>clock_timestamp()
    union all
    select 'publication',p.id,t.agent_id,left(p.parameters->>'title',120)
    from github_publication p join task t on t.owner_id=p.owner_id and t.id=p.task_id
    where p.owner_id=${owner} and p.state='pending' and p.expires_at>clock_timestamp()
    union all
    select 'flow',w.id,w.agent_id,left(t.objective,120)
    from work_chain w join task t on t.owner_id=w.owner_id and t.id=w.current_task
    where ${personal} and w.owner_id=${owner} and (w.held or w.status='waiting')
    order by kind,id`);
  return result.rows;
}
