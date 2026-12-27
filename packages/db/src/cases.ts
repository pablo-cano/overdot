import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import {
  assessReply,
  caseChange,
  type CaseSample,
  type StudioTool,
  type ModelPermission,
  type Locale,
  type ApiError,
} from '@overdot/core';
import type { TaskTransaction } from './task-storage';
import type { Database } from './database';
import { enqueueTask } from './tasks';

export type SavedCase = { id: string; revision: number; agent: string; project: string | null; sample: CaseSample };
type Source = {
  id: string;
  lane: 'task' | 'turn';
  agent: string;
  project: string | null;
  prompt: string;
  reply: string;
};
function sources(owner: string) {
  return sql`select t.id,'task' lane,t.agent_id agent,t.project_id project,left(t.objective,1200) prompt,left(a.reply,480) reply,t.created_at
 from task t join task_attempt a on a.task_id=t.id and a.number=t.attempt_count where t.owner_id=${owner} and t.state='completed'
 union all select u.id,'turn',c.agent_id,c.project_id,left(u.prompt,1200),left(u.reply,480),u.created_at
 from conversation_turn u join conversation c on c.id=u.conversation_id where c.owner_id=${owner} and u.state='completed'`;
}
export async function saveCase(
  tx: TaskTransaction,
  owner: string,
  form: Extract<StudioTool, { action: 'saveCase' }>,
): Promise<{} | ApiError> {
  const { id, agent, project, sample, revision } = form;
  const { source, skill } = sample;
  if (
    source &&
    !(
      await tx.execute(
        sql`select 1 from (${sources(owner)}) origin where id=${source.id} and lane=${source.lane} and project is not distinct from ${project ?? null}::uuid and agent=${agent}`,
      )
    ).rowCount
  )
    return 'notFound';
  const result = await tx.execute(sql`insert into learning_case(owner_id,id,revision,agent_id,project_id,sample)
 select ${owner},${id},${revision + 1},${agent},${project ?? null},${JSON.stringify(sample)}::jsonb
 where exists(select from agent where owner_id=${owner} and id=${agent})
 and (${!project} or exists(select from project where owner_id=${owner} and id=${project ?? null}))
 and (${!skill} or exists(select from workspace_skill where owner_id=${owner} and id=${skill ?? null} and not archived))
 and coalesce((select max(revision) from learning_case where owner_id=${owner} and id=${id}),0)=${revision}
 on conflict do nothing`);
  return result.rowCount ? {} : 'revisionConflict';
}
export async function runCases(
  tx: TaskTransaction,
  owner: string,
  form: Extract<StudioTool, { action: 'runCases' }>,
  locale: Locale,
  permit: ModelPermission,actor=owner,
): Promise<ApiError | undefined> {
  if ((await tx.execute(sql`select 1 from case_execution where owner_id=${owner} and suite=${form.id}`)).rowCount)
    return 'idempotencyConflict';
  const [agent] = (
    await tx.execute<{ revision: number }>(
      sql`select profile_revision revision from agent where owner_id=${owner} and id=${form.agent} for share`,
    )
  ).rows;
  if (!agent) return 'notFound';
  if (!(await tx.execute(sql`insert into evaluation_budget(owner_id,suite,parallelism,request_cap)
    values(${owner},${form.id},${form.parallelism ?? 1},${form.requestCap ?? Math.min(48,form.cases.length*4)}) on conflict do nothing`)).rowCount) return 'idempotencyConflict';
  for (const item of form.cases) {
    const [row] = (
      await tx.execute<SavedCase>(sql`select id,revision,agent_id agent,project_id project,sample from learning_case
    where owner_id=${owner} and id=${item.id} order by revision desc limit 1 for share`)
    ).rows;
    if (!row || row.revision !== item.revision) return 'revisionConflict';
    const task = await enqueueTask(
      tx,
      owner,
      {
        agentId: form.agent,initiatorId:actor===owner?undefined:actor,
        locale,
        requestId: randomUUID(),
        objective: row.sample.prompt,
        project: row.project ? { projectId: row.project, includeKnowledge: false } : undefined,
      },
      permit,
      { isolated: true, maxChildren: 0, toolLimit: 1 },
    );
    if ('error' in task) return task.error;
    await tx.execute(sql`insert into case_execution(owner_id,case_id,revision,suite,task_id,profile)
   values(${owner},${item.id},${item.revision},${form.id},${task.id},${agent.revision})`);
  }
}
export async function caseHistory(db: Database, owner: string) {
  const rows = (
    await db.execute<{
      suite: string;
      attempts: number;
      task: string;
      id: string;
      revision: number;
      profile: number;
      agent: string;
      project: string | null;
      sample: CaseSample;
      provider: string;
      model: string | null;
      requests: number;
      state: string;
      reply: string | null;
      ms: number | null;
      input: number | null;
      output: number | null;
      skills: string[];
      language: string;
      effort: string | null;
      config: string;
    }>(sql`
 select e.suite,t.attempt_count attempts,t.id task,c.id,c.revision,e.profile,t.agent_id agent,c.project_id project,c.sample,t.provider,t.model,coalesce(a.model_requests,0) requests,t.state,t.locale as language,t.reasoning_effort effort,
 (dense_rank() over(order by t.instructions,t.skill_snapshot,t.reasoning_effort))::text config,
 a.reply,array(select (s->>'name')||' v'||(s->>'revision') from jsonb_array_elements(t.skill_snapshot) s) skills,
 (extract(epoch from a.finished_at-a.started_at)*1000)::int ms,
 case when a.model_requests=1 and t.attempt_count=1 then (a.usage->>'inputTokens')::int end input,
 case when a.model_requests=1 and t.attempt_count=1 then (a.usage->>'outputTokens')::int end output
 from case_execution e join learning_case c on c.owner_id=e.owner_id and c.id=e.case_id and c.revision=e.revision
 join task t on t.owner_id=c.owner_id and t.id=e.task_id left join task_attempt a on a.task_id=t.id and a.number=t.attempt_count
 where e.owner_id=${owner} order by t.created_at desc,t.id limit 120`)
  ).rows;
  const history = rows.map(({ reply, ...r }) => {
    const verdict =
      reply?.trim() && r.state === 'completed' ? assessReply(reply, r.sample.expected, r.sample.forbidden) : null;
    return { ...r, pass: verdict && !verdict.unknown ? verdict.pass : null };
  });
  return history.map((row, i) => {
    const prior = history
      .slice(i + 1)
      .find(
        (r) =>
          r.id === row.id &&
          r.revision === row.revision &&
          r.language === row.language &&
          r.agent === row.agent &&
          r.pass !== null,
      );
    return { ...row, change: caseChange(prior?.pass ?? null, row.pass) };
  });
}
export async function modelRecords(db: Database, owner: string) {
  return observations(await caseHistory(db, owner));
}
export function observations(history: Awaited<ReturnType<typeof caseHistory>>) {
  return history.map(({ suite, attempts, sample, profile, change, skills, task, effort, ...record }) => ({
    ...record,
    category: sample.category,
  }));
}
export async function caseLibrary(db: Database, owner: string) {
  const records = (
    await db.execute<SavedCase>(
      sql`select id,revision,agent_id agent,project_id project,sample from learning_case where owner_id=${owner} order by saved_at desc limit 100`,
    )
  ).rows;
  const originals = (
    await db.execute<Source>(sql`select * from (${sources(owner)}) src order by created_at desc limit 24`)
  ).rows;
  const patterns=(await db.execute<{agent:string;project:string|null;category:string;expected:string;prompt:string;task:string;hits:number}>(sql`
    select t.agent_id agent,t.project_id project,r.title category,r.pending expected,
      (array_agg(left(t.objective,1200) order by o.recorded_at desc))[1] prompt,
      (array_agg(t.id order by o.recorded_at desc))[1] task,count(distinct t.id)::int hits
    from learning_preference p join memory_rule r using(owner_id)
    join rule_origin o on o.rule_id=r.id join task t on t.owner_id=r.owner_id and t.id=o.task_id
    where p.owner_id=${owner} and p.enabled and t.state='completed' and sha256(convert_to(r.pending,'UTF8'))=o.correction
      and r.alternative is null and r.pending is not null and length(r.pending)<=300
    group by t.agent_id,t.project_id,r.id,r.title,r.pending,p.threshold
    having count(distinct t.id)>=p.threshold order by max(o.recorded_at) desc limit 12`)).rows;
  return { patterns, records, originals, history: await caseHistory(db, owner) };
}
