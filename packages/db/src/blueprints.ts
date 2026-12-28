import { sql } from 'drizzle-orm';
import { blueprintSteps, type FlowAction, type Blueprint } from '@overdot/core';
import type { TaskTransaction } from './task-storage';
import type { Database } from './database';
type Template = { id: string; revision: number; definition: Blueprint };
type Chain = Extract<FlowAction, { action: 'chain' }>;
export async function saveTemplate(
  tx: TaskTransaction,
  owner: string,
  command: Extract<FlowAction, { action: 'saveBlueprint' }>,
) {
  const { id, definition, revision, source } = command;
  for (const { skill } of definition.steps)
    if (skill) {
      if (
        !(
          await tx.execute(
            sql`select from skill_revision where owner_id=${owner} and skill_id=${skill.id} and revision=${skill.version}`,
          )
        ).rowCount
      )
        return false;
    }
  const result = await tx.execute(sql`insert into workflow_blueprint(owner_id,id,revision,definition,source_id)
  select ${owner},${id},${revision + 1},${JSON.stringify(definition)}::jsonb,${source ?? null}
  where (${!source} or exists(select from work_chain where owner_id=${owner} and id=${source ?? null} and status='done'))
  and not exists(select from workflow_blueprint where owner_id=${owner} and id=${id} and archived)
  and coalesce((select max(revision) from workflow_blueprint where owner_id=${owner} and id=${id}),0)=${revision} on conflict do nothing`);
  return !!result.rowCount;
}
export async function matchesSkill(
  tx: TaskTransaction,
  owner: string,
  agent: string,
  skill: Blueprint['steps'][number]['skill'],
) {
  if (!skill) return true;
  return !!(
    await tx.execute(
      sql`select 1 from agent_skill where agent_id=${agent} and owner_id=${owner} and enabled and skill_id=${skill.id} and revision=${skill.version} for share`,
    )
  ).rowCount;
}
export async function templateChain(
  tx: TaskTransaction,
  owner: string,
  command: Extract<FlowAction, { action: 'useBlueprint' }>,
): Promise<Chain | undefined> {
  const [row] = (
    await tx.execute<Template>(
      sql`select id,revision,definition from workflow_blueprint where owner_id=${owner} and id=${command.template} and revision=${command.revision} and not archived for share`,
    )
  ).rows;
  if (!row) return;
  const steps = blueprintSteps(row.definition, command.agents, command.input, command.values);
  if (
    !steps ||
    steps.some(
      (s) =>
        s.prompt.length > 4000 || (s.alternative!==undefined&&(!s.alternative.trim()||s.alternative.length>4000)) || (s.otherwise !== undefined && (!s.otherwise.trim() || s.otherwise.length > 4000)),
    )
  )
    return;
  for (const [i, s] of row.definition.steps.entries()) {
    if (!(await matchesSkill(tx, owner, command.agents[i]!, s.skill))) return;
  }
  return {
    action: 'chain',
    agent: command.agents[0]!,
    id: command.id,
    quorum: row.definition.quorum === 2 ? 2 : command.quorum,
    requestCap: row.definition.cap,
    steps,
    reviewId: command.reviewId,
  };
}
export async function blueprintView(db: Database, owner: string) {
  const records = (
    await db.execute<Template>(
      sql`select id,revision,definition from workflow_blueprint where owner_id=${owner} and not archived order by saved_at desc limit 64`,
    )
  ).rows;
  const sources = (
    await db.execute<{
      id: string;
      plan: Chain['steps'];
      requestCap: number;
    }>(sql`select w.id,w.plan,w.request_cap "requestCap" from work_chain w
 join task t on t.owner_id=w.owner_id and t.id=w.current_task
 where w.owner_id=${owner} and w.status='done' and t.conversation_id is null and not exists(select from atlas_run r where r.id=w.id)
 and w.coordinator is null
 order by w.created_at desc limit 16`)
  ).rows;
  const reviews = (
    await db.execute<{ id: string; name: string; page: number }>(
      sql`select r.id,r.name,r.page from field_review r join artifact a on a.owner_id=r.owner_id and a.id=r.artifact_id and a.state='ready' and a.sha256=r.digest where r.owner_id=${owner} order by r.created_at desc limit 24`,
    )
  ).rows;
  const runs = (
    await db.execute<{
      id: string;
      blueprint: string;
      recovery:number|null;
      title:string;
      role:string;
      agent:string;
      total:number;
      revision: number;
      position: number;
      status: 'running' | 'waiting' | 'done' | 'failed' | 'stopped';
      task: string;
      state: string;
      requests:number;
      cap:number;
      held:boolean;
      blocked:boolean;
      trail:{task:string;step:number;result:'checked'|'recorded'|'mismatch'|'loop'|'failed';branch:string|null}[];
    }>(
      sql`select w.id,w.blueprint_id blueprint,w.blueprint_revision revision,w.position,w.status,w.current_task task,t.state,
      case when w.status='failed' and w.coordinator is null and t.rehearsal and w.recoveries<2
        and w.requests<w.request_cap and w.receipts->-1->>'task'=t.id::text then w.revision end recovery,
      w.requests,w.request_cap cap,w.held,w.blocked,t.agent_id agent,jsonb_array_length(w.plan) total,
      b.definition->>'name' title,b.definition->'steps'->w.position->>'role' role,
      coalesce((select jsonb_agg(jsonb_build_object('task',a.id,'step',entry->'step','result',entry->>'result',
        'branch',a.event_data->'execution'->>'branch') order by n)
        from jsonb_array_elements(w.receipts) with ordinality as r(entry,n)
        join task a on a.owner_id=w.owner_id and a.id=(entry->>'task')::uuid),'[]'::jsonb) trail
      from work_chain w join task t on t.owner_id=w.owner_id and t.id=w.current_task
      join workflow_blueprint b on b.owner_id=w.owner_id and b.id=w.blueprint_id and b.revision=w.blueprint_revision
      where w.owner_id=${owner} and w.blueprint_id is not null order by (w.status in ('running','waiting')) desc,w.created_at desc limit 64`,
    )
  ).rows;
  const assignments=(await db.execute<{agent:string;skill:string;version:number}>(sql`
    select agent_id agent,skill_id skill,revision version from agent_skill where owner_id=${owner} and enabled`)).rows;
  const ids=Array.from(new Set(runs.flatMap(r=>[r.task,...r.trail.map(e=>e.task)])));
  const metrics=ids.length?(await db.execute<{
    agent:string;provider:string;model:string|null;finished:number;seconds:number|null;
    requests:number;input:number|null;output:number|null;
  }>(sql`
    with measured as (
      select t.id,t.agent_id,t.provider,t.model,t.state,t.created_at,t.finished_at,
        coalesce(sum(a.model_requests),0) calls,
        bool_or(a.model_requests>0 and (a.usage->>'inputTokens' is null or a.usage->>'outputTokens' is null
          or (a.model_requests>1 and coalesce((a.usage->>'calls')::int,0)<>a.model_requests))) incomplete,
        sum((a.usage->>'inputTokens')::numeric) filter(where a.model_requests>0) tokens_in,
        sum((a.usage->>'outputTokens')::numeric) filter(where a.model_requests>0) tokens_out
      from task t left join task_attempt a on a.task_id=t.id
      where t.owner_id=${owner} and t.id in (${sql.join(ids.map(id=>sql`${id}::uuid`),sql`,`)})
      group by t.id
    )
    select agent_id agent,provider,model,count(*) filter(where state='completed')::int finished,
      (avg(extract(epoch from finished_at-created_at)) filter(where state='completed'))::float8 seconds,
      sum(calls)::int requests,
      case when not bool_or(incomplete) then sum(tokens_in)::float8 end input,
      case when not bool_or(incomplete) then sum(tokens_out)::float8 end output
    from measured group by agent_id,provider,model order by requests desc,agent_id,provider,model
  `)).rows:[];
  return { records, sources, reviews, runs, assignments,metrics };
}
