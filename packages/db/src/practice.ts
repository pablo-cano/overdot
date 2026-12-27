import { randomUUID } from 'node:crypto';
import { memoryTopic, extractRule, normalizeRule, type PracticeAction, type ApiError } from '@overdot/core';
import { sql } from 'drizzle-orm';
import { embed } from './semantic';
import { memoryView } from './consolidation';
import type { Database } from './database';
import type { TaskTransaction } from './task-storage';
import { lockWorkspaceManager } from './workspace-authority';
import { skillRepository } from './skills';

type Proposal = Omit<Extract<PracticeAction, { action: 'propose' }>, 'action'>;
type Rule = {
  id: string;
  title: string;
  body: string | null;
  pending: string | null;
  alternative: string | null;
  otherHits: number;
  stamp: number;
  agent: string | null;
  project: string | null;
  skill: string | null;
  version:number;
  hits: number;
};
const fields = sql`id,title,version,body,pending,alternative,other_hits as "otherHits",stamp,agent_id as agent,project_id as project,skill_id as skill,hits`;

async function consolidate(tx: TaskTransaction, owner: string, form: Proposal, source?:string): Promise<ApiError | null> {
  const { agent, project, skill, title, value } = form;
  const topic = memoryTopic(title);
  if (!topic || !normalizeRule(value) || (agent && project)) return 'invalid';
  const allowed = await tx.execute(sql`select 1 from workspace where owner_id=${owner}
 and (${!!project || !!agent} or organization_id is null)
 and ${agent ? sql`exists(select 1 from agent where owner_id=${owner} and id=${agent})` : sql`true`}
 and ${project ? sql`exists(select 1 from project where owner_id=${owner} and id=${project})` : sql`true`}
 and ${skill ? sql`exists(select 1 from workspace_skill where owner_id=${owner} and id=${skill})` : sql`true`} for no key update`);
  if (!allowed.rowCount) return 'forbidden';
  const [old] = (
    await tx.execute<Rule>(sql`select ${fields} from memory_rule where owner_id=${owner}
 and agent_id is not distinct from ${agent ?? null}::uuid and project_id is not distinct from ${project ?? null}::uuid order by (topic=${topic}) desc,changed_at desc,id for update`)
  ).rows.filter((r) => memoryTopic(r.title) === topic);
  if (!old) {
    const result =
      await tx.execute<{id:string}>(sql`insert into memory_rule(owner_id,agent_id,project_id,topic,title,pending,skill_id)
 select ${owner},${agent ?? null},${project ?? null},${topic},${title},${value},${skill ?? null}
 where (select count(*) from memory_rule where owner_id=${owner})<200 returning id`);
    if(source&&result.rows[0])await tx.execute(sql`insert into rule_origin(rule_id,task_id,correction) values(${result.rows[0].id},${source},sha256(convert_to(${value},'UTF8')))`);
    return result.rowCount ? null : 'busy';
  }
  const same = normalizeRule(old.pending ?? '') === normalizeRule(value);
  if (old.body && normalizeRule(old.body) === normalizeRule(value)) return null;
  if(source){
    if(old.pending&&!same&&old.alternative&&normalizeRule(old.alternative)!==normalizeRule(value))return 'revisionConflict';
    const inserted=await tx.execute(sql`insert into rule_origin(rule_id,task_id,correction) values(${old.id},${source},sha256(convert_to(${value},'UTF8'))) on conflict do nothing`);
    if(!inserted.rowCount)return null;
  }
  if (old.pending && !same) {
    if (old.alternative && normalizeRule(old.alternative) !== normalizeRule(value)) return 'revisionConflict';
    await tx.execute(
      sql`update memory_rule set alternative=coalesce(alternative,${value}),other_hits=other_hits+1,stamp=stamp+1,changed_at=now() where id=${old.id}`,
    );
    return null;
  }
  await tx.execute(sql`update memory_rule set pending=coalesce(pending,${value}),hits=case when ${same} then hits+1 else 1 end,
 skill_id=case when ${same} then coalesce(skill_id,${skill ?? null}) else ${skill ?? null} end,stamp=stamp+1,changed_at=now() where id=${old.id}`);
  return null;
}

async function semanticTopic(tx: TaskTransaction, owner: string, project: string | null, title: string) {
  if (!process.env.OVERDOT_EMBEDDING_PORT) return title;
  const topics = (
    await tx.execute<{
      title: string;
    }>(sql`select title from memory_rule where owner_id=${owner} and agent_id is null
 and project_id is not distinct from ${project}::uuid and (body is not null or pending is not null)
 order by changed_at desc limit 24`)
  ).rows;
  if (!topics.length || topics.some((t) => memoryTopic(t.title) === memoryTopic(title))) return title;
  const [v, ...others] = await embed(
    [title, ...topics.map((t) => t.title)].map((t) => 'query: ' + t),
    900,
  ).catch(() => []);
  if (!v) return title;
  const ranked = others
    .map((row, i) => ({ name: topics[i]!.title, score: row.reduce((s, n, j) => s + n * v[j]!, 0) }))
    .sort((a, b) => b.score - a.score);
  const first = ranked[0];
  return first && first.score >= 0.91 && first.score - (ranked[1]?.score ?? 0) > 0.025 ? first.name : title;
}

export async function captureRule(tx: TaskTransaction, id: string, kind: 'turn' | 'task', correction?: string) {
  const query =
    kind === 'turn'
      ? sql`select c.owner_id,c.project_id,t.prompt,t.skill_snapshot,t.created_at from conversation_turn t join conversation c on c.id=t.conversation_id where t.id=${id} and t.voice_session_id is null and not t.without_memory`
      : sql`select owner_id,project_id,objective as prompt,skill_snapshot,created_at from task where id=${id} and not rehearsal and parent_id is null and scheduled_for is null and coding_repository_id is null and navigation is null and lesson_source is null and not exists(select 1 from skill_trial where baseline=task.id or candidate=task.id) and not exists(select 1 from automation_occurrence where task_id=task.id)`;
  const [row] = (
    await tx.execute<{
      owner_id: string;
      project_id: string | null;
      prompt: string;
      skill: string | null;
    }>(sql`select s.owner_id,s.project_id,s.prompt,
 case when jsonb_array_length(s.skill_snapshot)=1 then s.skill_snapshot->0->>'skillId' end as skill
 from (${query}) s join practice_setting p using(owner_id) join workspace w using(owner_id)
 where w.organization_id is null and p.enabled and s.created_at>=p.changed_at for share of p`)
  ).rows;
  if (!row) return;
  const rule = extractRule(correction ? 'Correction: ' + correction : row.prompt);
  if (rule)
    await consolidate(tx, row.owner_id, {
      ...rule,
      title: await semanticTopic(tx, row.owner_id, row.project_id, rule.title),
      project: row.project_id ?? undefined,
      skill: row.skill ?? undefined,
    },correction&&kind==='task'?id:undefined);
}

export async function practiceView(db: Database, owner: string) {
  const [setting] = (
    await db.execute<{ enabled: boolean }>(sql`select enabled from practice_setting where owner_id=${owner}`)
  ).rows;
  const rules = (
    await db.execute<Rule & {history:{version:number;body:string;at:string}[];origins:string[]}>(sql`select ${fields},
     array(select task_id from rule_origin o join task t on t.id=o.task_id and t.owner_id=r.owner_id where o.rule_id=r.id order by o.recorded_at desc limit 12) origins,
     coalesce((select jsonb_agg(v) from (select h.version,h.body,h.recorded_at::text at from rule_history h where h.rule_id=r.id and h.version<>r.version order by h.version desc limit 8)v),'[]') history
     from memory_rule r where owner_id=${owner} order by changed_at desc`)
  ).rows;
  const results = (
    await db.execute<{
      skill: string;
      revision: number;
      passed: number;
      total: number;
    }>(sql`select skill_id as skill,revision,count(*) filter(where passed)::int as passed,count(*)::int as total
 from skill_outcome where owner_id=${owner} group by skill_id,revision order by skill_id,revision desc`)
  ).rows;
  const recent = (
    await db.execute<{
      task: string;
      objective: string;
      skill: string;
      revision: number;
      passed: boolean | null;
    }>(sql`select t.id as task,left(t.objective,120) as objective,s->>'skillId' as skill,(s->>'revision')::int as revision,o.passed
 from task t cross join lateral jsonb_array_elements(t.skill_snapshot) s left join skill_outcome o on o.task_id=t.id and o.skill_id=(s->>'skillId')::uuid
 where t.owner_id=${owner} and t.state='completed' and not t.rehearsal and t.parent_id is null and t.lesson_source is null order by t.created_at desc limit 40`)
  ).rows;
  return {
    enabled: setting?.enabled ?? false,
    ...(await memoryView(db, owner)),
    rules,
    results,
    recent,
    skills: await skillRepository(db, owner).list(),
  };
}

export async function practice(
  db: Database,
  owner: string,
  actor: string,
  form: PracticeAction,
): Promise<ApiError | null> {
  return db.transaction(async (tx) => {
    if (!(await lockWorkspaceManager(tx, owner, actor))) return 'forbidden';
    if (form.action === 'eraseVault') {
      if (owner !== actor) return 'forbidden';
      const erased = await tx.execute(sql`delete from site_vault where id=${form.id} and owner_id=${owner}`);
      return erased.rowCount ? null : 'notFound';
    }
    if (form.action === 'dream') {
      if (owner !== actor) return 'forbidden';
      await tx.execute(
        sql`insert into practice_setting(owner_id,dreaming) values(${owner},${form.enabled}) on conflict(owner_id) do update set dreaming=excluded.dreaming,reviewed_at=null`,
      );
      if (!form.enabled)
        await tx.execute(
          sql`delete from memory_digest where note_id in(select id from knowledge_entry where owner_id=${owner})`,
        );
      return null;
    }
    if (form.action === 'undo') {
      const changed = await tx.execute(
        sql`delete from knowledge_entry where owner_id=${owner} and project_id=${form.project} and import_batch=${form.batch} and version=1 and kind='memory'`,
      );
      return changed.rowCount ? null : 'revisionConflict';
    }
    if (form.action === 'summarize') {
      if (owner !== actor || form.left === form.right) return 'forbidden';
      const sources = await tx.execute(
        sql`select id from knowledge_entry where owner_id=${owner} and project_id=${form.project} and kind='memory' and ((id=${form.left} and version=${form.v1}) or (id=${form.right} and version=${form.v2})) for share`,
      );
      if (sources.rowCount !== 2) return 'revisionConflict';
      const origin = 'summary/' + form.left + '@' + form.v1 + '/' + form.right + '@' + form.v2;
      await tx.execute(sql`select from project where id=${form.project} and owner_id=${owner} for no key update`);
      const inserted =
        await tx.execute(sql`insert into knowledge_entry(owner_id,project_id,kind,title,body,source,import_batch)
      select ${owner},${form.project},'memory',${form.title},${form.body},${origin},${randomUUID()} where not exists(select from knowledge_entry where owner_id=${owner} and project_id=${form.project} and source=${origin})`);
      return inserted.rowCount ? null : 'revisionConflict';
    }
    if (form.action === 'import') {
      const batch = randomUUID();
      if (
        !(
          await tx.execute(
            sql`select id from project where owner_id=${owner} and id=${form.project} for no key update`,
          )
        ).rowCount
      )
        return 'notFound';
      for (const entry of form.entries) {
        await tx.execute(sql`insert into knowledge_entry(owner_id,project_id,kind,title,body,source,import_batch)
      select ${owner},${form.project},'memory',${entry.title},${entry.body},${'import/' + form.source},${batch}
      where not exists(select 1 from knowledge_entry where owner_id=${owner} and project_id=${form.project} and kind='memory' and lower(trim(body))=lower(trim(${entry.body})))`);
      }
      return null;
    }
    if (form.action === 'settings') {
      if (actor !== owner) return 'forbidden';
      await tx.execute(sql`insert into practice_setting(owner_id,enabled) values(${owner},${form.enabled})
 on conflict(owner_id) do update set enabled=excluded.enabled,changed_at=now()`);
      return null;
    }
    if (form.action === 'propose') return consolidate(tx, owner, form);
    if (form.action === 'rate') {
      const result = await tx.execute(sql`insert into skill_outcome(owner_id,task_id,skill_id,revision,passed)
 select t.owner_id,t.id,${form.skill},(s->>'revision')::int,${form.passed} from task t cross join lateral jsonb_array_elements(t.skill_snapshot) s
 where t.id=${form.task} and t.owner_id=${owner} and t.state='completed' and not t.rehearsal and t.parent_id is null and t.lesson_source is null and s->>'skillId'=${form.skill}
 on conflict(task_id,skill_id) do update set passed=excluded.passed`);
      return result.rowCount ? null : 'notFound';
    }
    const [row] = (
      await tx.execute<Rule>(
        sql`select ${fields} from memory_rule where owner_id=${owner} and id=${form.id} and stamp=${form.stamp} for update`,
      )
    ).rows;
    if (!row) return 'revisionConflict';
    if(form.action==='restoreRule'){
      if(row.pending||!row.body||form.version===row.version)return 'revisionConflict';
      const restored=await tx.execute(sql`update memory_rule r set pending=h.body,hits=1,stamp=stamp+1,changed_at=now()
       from rule_history h where h.rule_id=r.id and r.id=${row.id} and h.version=${form.version}`);
      return restored.rowCount?null:'notFound';
    }
    if (
      form.action === 'resolve' &&
      (form.decision === 'forget' || (form.decision === 'dismiss' && !row.body && !row.alternative))
    ) {
      await tx.execute(sql`delete from memory_rule where id=${row.id}`);
      return null;
    }
    if (!row.pending) return 'revisionConflict';
    if (form.action === 'improve') {
      if (row.hits < 2) return 'invalid';
      const skills = skillRepository(tx, owner);
      const target = (await skills.list()).find((s) => s.skillId === form.skill);
      if (!target || target.revision !== form.revision) return 'revisionConflict';
      const saved = await skills.revise(actor, form.skill, {
        name: target.name,
        expectedRevision: form.revision,
        instructions: form.instructions,
      });
      if (typeof saved === 'string') return saved;
      if (!row.body && !row.alternative) {
        await tx.execute(sql`delete from memory_rule where id=${row.id}`);
        return null;
      }
    }
    const accept = form.action === 'resolve' && form.decision === 'accept';
    if(accept)await tx.execute(sql`insert into rule_history(rule_id,version,body) values(${row.id},${row.version+1},${row.pending})`);
    await tx.execute(sql`update memory_rule set body=case when ${accept} then pending else body end,version=version+${accept ? 1 : 0},
 stamp=stamp+1,pending=alternative,hits=other_hits,alternative=null,other_hits=0,skill_id=null,changed_at=now() where id=${row.id}`);
    return null;
  });
}
