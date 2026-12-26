import {saveCase,runCases} from './cases';
import { embed } from './semantic';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import type { ApiError, Locale, ModelPermission, SkillRevision, StudioTool, widgets } from '@overdot/core';
import { sql } from 'drizzle-orm';
import type { Database } from './database';
import { lockWorkspaceManager } from './workspace-authority';
import { enqueueTask } from './tasks';
import { eventConfig, eventData, assessReply, parseTrial, executionLimits, type EventConfig } from '@overdot/core';
const hash = (key: string) => createHash('sha256').update(key).digest('hex');

export async function acceptHook(db: Database, key: string, id: string, input: unknown = {}) {
  if (!/^[a-f0-9]{64}$/u.test(key)) return false;
  return db.transaction(async (tx) => {
    const [b] = (
      await tx.execute<{
        id: string;
        fields: EventConfig['fields'];
        conditions: EventConfig['conditions'];
      }>(sql`select b.id,b.fields,b.conditions from event_binding b join automation a on a.id=b.automation_id and b.version=a.version
 where a.enabled and b.digest=${hash(key)} and b.event='webhook' for update of b`)
    ).rows;
    if (!b) return false;
    if (
      (await tx.execute(sql`select 1 from event_delivery where binding_id=${b.id} and request_id=${id}`))
        .rowCount
    )
      return true;
    const payload = eventData(input, b);
    if (payload === null) return 'invalid' as const;
    if (payload === false) return 'filtered' as const;
    const added = await tx.execute(sql`insert into event_delivery(binding_id,request_id,payload)
 select ${b.id},${id},${JSON.stringify(payload)}::jsonb where (select count(*) from event_delivery where binding_id=${b.id})<100
 on conflict do nothing`);
    return (
      !!added.rowCount ||
      !!(await tx.execute(sql`select 1 from event_delivery where binding_id=${b.id} and request_id=${id}`))
        .rowCount
    );
  });
}

class TrialError extends Error {
  constructor(readonly reason: ApiError) {
    super(reason);
  }
}
export async function studioTools(
  db: Database,
  owner: string,
  actor: string,
  form: StudioTool,
  locale: Locale,
  permit: ModelPermission,
): Promise<ApiError | { key?: string }> {
  try {
    return await db.transaction(async (tx) => {
      if (!(await lockWorkspaceManager(tx, owner, actor))) return 'forbidden' as const;
      await tx.execute(sql`select 1 from workspace where owner_id=${owner} for no key update`);
      if(form.action==='saveCase'||form.action==='runCases'){
        if(actor!==owner)return 'forbidden' as const;
        if(form.action==='saveCase')return saveCase(tx,owner,form);
        const reason=await runCases(tx,owner,form,locale,permit);
        if(reason)throw new TrialError(reason);
        return {};
      }
      if (form.action === 'observe' || form.action === 'acknowledge') {
        if (actor !== owner) return 'forbidden' as const;
        const changed = await tx.execute(
          form.action === 'acknowledge'
            ? sql`update studio_connector set noticed_at=null where owner_id=${owner} and id=${form.id} and date_trunc('milliseconds',noticed_at)=${form.at}::timestamptz`
            : sql`update studio_connector set observe=${form.observe},match_text=${form.match ?? null},poll_token=null,noticed_at=null,poll_after=null where owner_id=${owner} and id=${form.id} and revision=${form.revision} and enabled and state='ready' and exists(select from work_preference where owner_id=${owner} and proactive)`,
        );
        return changed.rowCount ? {} : ('revisionConflict' as const);
      }
      if (form.action === 'archiveSkill') {
        const res = await tx.execute(sql`update workspace_skill s set archived=${form.archive}
         where s.id=${form.id} and s.owner_id=${owner} and s.archived<>${form.archive}
         and not exists(select from agent_skill a where a.owner_id=s.owner_id and a.skill_id=s.id)
         and (select max(r.revision) from skill_revision r where r.owner_id=s.owner_id and r.skill_id=s.id)=${form.revision}`);
        return res.rowCount ? {} : ('revisionConflict' as const);
      }
      if (form.action === 'fallback') {
        const [agent] = (
          await tx.execute<import('@overdot/core').AgentModel>(
            sql`select model,provider,reasoning_effort as "reasoningEffort" from agent where owner_id=${owner} and id=${form.agent} and model=${form.primary} for share`,
          )
        ).rows;
        if (!agent || agent.provider === 'deterministic' || form.secondary === agent.model)
          return 'invalid' as const;
        const other = form.secondaryProvider !== agent.provider ? form.secondaryProvider : undefined;
        if (other && actor !== owner) return 'forbidden' as const;
        if (
          form.secondary &&
          !permit({ ...agent, model: form.secondary, ...(other && { provider: other, reasoningEffort: null }) })
        )
          return 'providerUnavailable' as const;
        await tx.execute(sql`delete from agent_fallback where owner_id=${owner} and agent_id=${form.agent}`);
        if (form.secondary)
          await tx.execute(
            sql`insert into agent_fallback(owner_id,agent_id,primary_model,secondary,secondary_provider) values(${owner},${form.agent},${form.primary},${form.secondary},${other ?? null})`,
          );
        return {};
      }
      if (form.action === 'proactive' || form.action === 'dismiss') {
        if (owner !== actor) return 'forbidden' as const;
        if (form.action === 'dismiss')
          await tx.execute(sql`delete from work_opportunity where owner_id=${owner} and id=${form.id}`);
        else if (form.enabled)
          await tx.execute(
            sql`insert into work_preference(owner_id,proactive) values(${owner},true) on conflict(owner_id) do update set proactive=true`,
          );
        else {
          await tx.execute(sql`delete from work_preference where owner_id=${owner}`);
          await tx.execute(
            sql`update studio_connector set observe=false,match_text=null,noticed_at=null,poll_token=null where owner_id=${owner} and observe`,
          );
        }
        return {};
      }
      if (form.action === 'trigger') {
        if (owner !== actor) return 'forbidden' as const;
        const config = eventConfig.safeParse({ fields: form.fields ?? [], conditions: form.conditions ?? [] });
        if (!config.success || (form.event !== 'webhook' && config.data.fields.length))
          return 'invalid' as const;
        const [a] = (
          await tx.execute<{ enabled: boolean }>(
            sql`select enabled from automation where owner_id=${owner} and id=${form.automation} and version=${form.version} and cancelled_at is null for update`,
          )
        ).rows;
        if (!a || (!a.enabled && form.event !== 'off')) return 'revisionConflict' as const;
        await tx.execute(
          sql`delete from event_binding where owner_id=${owner} and automation_id=${form.automation}`,
        );
        if (form.event === 'off') return {};
        const key = form.event === 'webhook' ? randomBytes(32).toString('hex') : undefined;
        await tx.execute(
          sql`insert into event_binding(owner_id,automation_id,version,event,digest,fields,conditions) values(${owner},${form.automation},${form.version},${form.event},${key ? hash(key) : null},${JSON.stringify(config.data.fields)}::jsonb,${JSON.stringify(config.data.conditions)}::jsonb)`,
        );
        return { key };
      }
      if (form.action === 'trial') {
        if ((await tx.execute(sql`select 1 from skill_trial where id=${form.id}`)).rowCount)
          return 'idempotencyConflict' as const;
        const [agent] = (await tx.execute<{ limit: number }>(
          sql`select tool_limit as "limit" from agent where owner_id=${owner} and id=${form.agent} for share`,
        )).rows;
        if (!agent) return 'notFound' as const;
        const samples = [form, ...(form.more ?? [])].map(sample => ({ sample, rule: parseTrial(sample.expected) }));
        const toolLimit = Math.min(agent.limit, executionLimits.toolCalls);
        for (const { sample, rule } of samples) {
          if (!sample.expected.startsWith('@trial ')) continue;
          if (!rule || (rule.calls && rule.calls.length > toolLimit)) return 'trialUnavailable' as const;
        }
        const revisions = (
          await tx.execute<SkillRevision>(
            sql`select skill_id as "skillId",revision,name,instructions from skill_revision where owner_id=${owner} and skill_id=${form.skill} and revision between ${form.revision - 1} and ${form.revision} order by revision`,
          )
        ).rows;
        if (revisions.length !== 2) return 'notFound' as const;
        for (const [number, { sample, rule }] of samples.entries()) {
          const simulation = rule?.calls ? 1 : null;
          const ids: string[] = [];
          for (const trial of revisions) {
            const task = await enqueueTask(
              tx,
              owner,
              {
                requestId: randomUUID(),
                objective: sample.prompt,
                agentId: form.agent,
                locale,
                initiatorId: owner === actor ? undefined : actor,
              },
              permit,
              { trial, toolLimit: simulation ? toolLimit : 1, maxChildren: 0 },
            );
            if ('error' in task) throw new TrialError(task.error);
            ids.push(task.id);
          }
          await tx.execute(
            sql`insert into skill_trial(id,owner_id,skill_id,revision,expected,baseline,candidate,forbidden,suite,simulation) values(${number ? randomUUID() : form.id},${owner},${form.skill},${form.revision},${sample.expected},${ids[0]},${ids[1]},${sample.forbidden ?? ''},${form.id},${simulation})`,
          );
        }
        return {};
      }
      if (form.action === 'refreshPage') {
        const [page] = (
          await tx.execute<{ id: string }>(
            sql`select id from studio_page where owner_id=${owner} and id=${form.id} and revision=${form.revision} and connector=${form.connector} and connector_revision=${form.sourceRevision} for update`,
          )
        ).rows;
        if (!page) return 'revisionConflict' as const;
        const changed = await tx.execute(
          sql`update studio_connector set state='pending',requested_at=now(),revision=revision+1,failure=null,reading=null where owner_id=${owner} and id=${form.connector} and revision=${form.sourceRevision} and state in ('ready','failed') and enabled and (requested_at is null or requested_at<now()-interval '5 seconds')`,
        );
        if (!changed.rowCount) return 'busy' as const;
        await tx.execute(
          sql`update studio_page set connector_revision=connector_revision+1 where owner_id=${owner} and connector=${form.connector} and connector_revision=${form.sourceRevision}`,
        );
        return {};
      }
      if (form.action === 'remove') {
        const result = await tx.execute(
          sql`delete from studio_page where owner_id=${owner} and id=${form.id} and revision=${form.revision}`,
        );
        return result.rowCount ? {} : ('revisionConflict' as const);
      }
      if (
        form.project &&
        !(await tx.execute(sql`select 1 from project where owner_id=${owner} and id=${form.project}`)).rowCount
      )
        return 'notFound' as const;
      if (
        form.feed &&
        !(
          await tx.execute(
            sql`select id from studio_connector where owner_id=${owner} and id=${form.feed.id} and revision=${form.feed.revision} and enabled and state='ready' and reading is not null for share`,
          )
        ).rowCount
      )
        return 'revisionConflict' as const;
      const readers = form.audience ?? [];
      if (readers.length) {
        const members = await panelReaders(tx, owner);
        if (readers.some((r) => !members.some((m) => m.id === r.account))) return 'forbidden' as const;
      }
      const audience = JSON.stringify(Object.fromEntries(readers.map((r) => [r.account, r.data])));
      const project = form.project ?? null,
        items = JSON.stringify(form.widgets);
      const saved = await tx.execute(
        form.previous
          ? sql`update studio_page set audience=${audience}::jsonb,auto_refresh=${!!form.automatic && !!form.feed},connector=${form.feed?.id ?? null},connector_revision=${form.feed?.revision ?? null}, title=${form.title},body=${form.body},widgets=${items}::jsonb,project_id=${project},revision=revision+1,updated_at=now()
 where owner_id=${owner} and id=${form.previous.id} and revision=${form.previous.revision}`
          : sql`insert into studio_page(audience,auto_refresh,owner_id,connector,connector_revision,title,body,widgets,project_id)
 select ${audience}::jsonb,${!!form.automatic && !!form.feed},${owner},${form.feed?.id ?? null},${form.feed?.revision ?? null},${form.title},${form.body},${items}::jsonb,${project} where (select count(*) from studio_page where owner_id=${owner})<30`,
      );
      return saved.rowCount ? {} : form.previous ? ('revisionConflict' as const) : ('busy' as const);
    });
  } catch (e) {
    if (e instanceof TrialError) return e.reason;
    throw e;
  }
}

export async function toolView(db: Database, owner: string) {
  const triggers = (
    await db.execute<{
      id: string;
      name: string;
      version: number;
      event: string | null;
      received: number;
      fields: string[] | null;
      conditions: EventConfig['conditions'] | null;
    }>(sql`select a.id,a.name,a.version,b.event,b.fields,b.conditions,(select count(*)::int from event_delivery where binding_id=b.id) as received from automation a
 left join event_binding b on a.id=b.automation_id and a.version=b.version where a.enabled and a.owner_id=${owner} order by a.name`)
  ).rows;
  const maintenance = (
    await db.execute<{
      id: string;
      name: string;
      revision: number;
      archived: boolean;
      uses: number;
      assigned: boolean;
      overlap: string | null;
      failures: number;
    }>(sql`with latest as materialized (
    select distinct on (s.id) s.id,s.archived,r.name,r.instructions,r.revision from workspace_skill s
    join skill_revision r on r.skill_id=s.id and r.owner_id=s.owner_id where s.owner_id=${owner} order by s.id,r.revision desc
  ), usage_log as (
    select jsonb_array_elements(skill_snapshot)->>'skillId' as id from task where owner_id=${owner} and not rehearsal and created_at>=now()-interval '30 days' and state='completed'
    union all select jsonb_array_elements(t.skill_snapshot)->>'skillId' from conversation_turn t join conversation c on c.id=t.conversation_id where c.owner_id=${owner} and t.created_at>=now()-interval '30 days' and t.state='completed'
  ), counts as (select id,count(*)::int n from usage_log group by id)
  select l.id,l.name,l.revision,l.archived,coalesce(c.n,0) uses,exists(select from agent_skill a where a.skill_id=l.id and a.owner_id=${owner}) assigned,
  (select count(*)::int from skill_outcome x where x.owner_id=${owner} and x.skill_id=l.id and x.revision=l.revision and not x.passed) failures,
  (select o.name from latest o where o.id<>l.id and not o.archived and (lower(trim(o.name))=lower(trim(l.name)) or lower(trim(o.instructions))=lower(trim(l.instructions))) order by o.id limit 1) overlap
  from latest l left join counts c on c.id=l.id::text order by l.archived,uses,l.name`)
  ).rows;
  const trials = (
    await db.execute<{
      id: string;
      name: string;
      expected: string;
      prompt: string;
      skill: string;
      agent: string;
      model: string | null;
      task: string;
      revision: number;
      state: string;
      simulation: number | null;
      trace: string[] | null;
      reply: string | null;
      forbidden: string;
      similarity: number | null;
      suite: string | null;
      seconds: number | null;
      tokens: number | null;
    }>(sql`with recent as (select * from skill_trial where owner_id=${owner} order by created_at desc limit 10)
 select r.id,r.skill_id skill,t.agent_id agent,t.model,t.skill_snapshot->0->>'name' as name,r.expected,t.objective as prompt,t.id as task,(t.skill_snapshot->0->>'revision')::int as revision,t.state,
 r.simulation,a.reply,a.trial_calls as trace,r.forbidden,r.suite,r.semantic_scores[case when t.id=r.baseline then 1 else 2 end] as similarity,
 round(extract(epoch from (a.finished_at-a.started_at)))::int as seconds,
 (a.usage->>'inputTokens')::int+(a.usage->>'outputTokens')::int as tokens
 from recent r join task t on t.owner_id=r.owner_id and t.id in(r.baseline,r.candidate)
 left join task_attempt a on a.task_id=t.id and a.number=t.attempt_count order by r.created_at desc,r.id,revision`)
  ).rows;
  const feeds = (
    await db.execute<{ id: string; name: string; revision: number }>(
      sql`select id,name,revision from studio_connector where owner_id=${owner} and enabled and state='ready' and reading is not null order by name`,
    )
  ).rows;
  const pages = (
    await db.execute<{
      id: string;
      revision: number;
      title: string;
      body: string;
      project: string | null;
      widgets: (typeof widgets)[number][];
      total: number;
      done: number;
      failed: number;
      memory: number;
      passed: number;
      rated: number;
      ready: number;
      connections: number;
      connector: string | null;
      audience: Record<string, boolean>;
      automatic: boolean;
      sourceRevision: number | null;
      reading: string | null;
      sourceName: string | null;
      tested: string | null;
      sourceState: string | null;
    }>(sql`select p.audience,p.auto_refresh automatic,p.connector,p.connector_revision as "sourceRevision",f.name as "sourceName",f.state as "sourceState",f.tested_at::text tested,case when f.state='ready' then f.reading end as reading,p.id,p.revision,p.title,p.body,p.project_id as project,p.widgets,metrics.*,ratings.*,services.*,
 (select count(*)::int from knowledge_entry k where k.owner_id=p.owner_id and (p.project_id is null or k.project_id=p.project_id)) as memory
 from studio_page p left join studio_connector f on f.owner_id=p.owner_id and p.connector=f.id and p.connector_revision=f.revision and f.enabled cross join lateral (select count(*)::int as total,count(*) filter(where state='completed')::int as done,count(*) filter(where state='failed')::int as failed from task t where t.owner_id=p.owner_id and t.parent_id is null and (p.project_id is null or p.project_id=t.project_id)) metrics
 cross join lateral(select count(*) filter(where passed)::int as passed,count(*)::int as rated from skill_outcome o join task t on t.id=o.task_id where o.owner_id=p.owner_id and (p.project_id is null or p.project_id=t.project_id)) ratings
 cross join lateral(select count(*) filter(where state='ready')::int as ready,count(*)::int as connections from studio_connector c where c.owner_id=p.owner_id) services
 where p.owner_id=${owner} order by p.updated_at desc`)
  ).rows;
  return {
    feeds,
    maintenance,
    pages,
    trials: trials.map(({ reply, trace, ...row }) => {
      const unsupported = !row.simulation && parseTrial(row.expected)?.calls;
      const verdict = assessReply(reply ?? '', row.expected, row.forbidden, unsupported ? null : trace);
      return {
        ...row,
        ...verdict,
        observed: row.expected.startsWith('@trial ') ? [reply?.slice(0,300),!unsupported && trace && JSON.stringify(trace)].filter(Boolean).join(' · ') : '',
        pass: row.state === 'completed' && !verdict.unknown ? verdict.pass : null,
      };
    }),
    triggers,
  };
}

export async function workflowSettings(db: Database, owner: string) {
  const fallback = (
    await db.execute<{ agent: string; primary: string; secondary: string }>(
      sql`select agent_id as agent,primary_model as primary,concat_ws(':',secondary_provider::text,secondary) secondary from agent_fallback where owner_id=${owner}`,
    )
  ).rows;
  const proactive = !!(await db.execute(sql`select from work_preference where owner_id=${owner} and proactive`))
    .rowCount;
  const changes = (
    await db.execute<{ previous: string; model: string }>(sql`select previous,model from (
 select concat_ws(':',original_provider::text,original_model) as previous, concat_ws(':',provider::text,model) model,created_at from task where owner_id=${owner} and original_model is not null
 union all select concat_ws(':',t.original_provider::text,t.original_model),concat_ws(':',t.provider::text,t.model),t.created_at from conversation_turn t join conversation c on c.id=t.conversation_id where c.owner_id=${owner} and t.original_model is not null
 ) recent order by created_at desc limit 5`)
  ).rows;
  const watches = proactive
    ? (
        await db.execute<{
          id: string;
          name: string;
          revision: number;
          observe: boolean;
          match: string | null;
        }>(
          sql`select id,name,revision,observe,match_text as match from studio_connector where owner_id=${owner} and enabled and state='ready' order by name`,
        )
      ).rows
    : [];
  return { fallback, proactive, changes, watches };
}
export async function panelReaders(db: Pick<Database, 'execute'>, owner: string) {
  return (
    await db.execute<{ id: string; name: string }>(
      sql`select u.id,u.name from workspace w join organization_member m on m.organization_id=w.organization_id join "user" u on u.id=m.account_id where w.owner_id=${owner} and m.role='member' order by u.name limit 100`,
    )
  ).rows;
}
export async function sharedPanels(db: Database, owner: string, actor: string) {
  return (
    await db.execute<{
      title: string;
      body: string;
      id: string;
      reading: string | null;
      tested: string | null;
    }>(sql`select p.id,p.title,p.body,c.reading,c.tested_at::text tested from studio_page p
 join workspace w on w.owner_id=p.owner_id join organization_member m on m.organization_id=w.organization_id and m.account_id=${actor}
 left join studio_connector c on p.connector=c.id and p.owner_id=c.owner_id and p.connector_revision=c.revision and c.enabled and c.state='ready' and p.audience->>${actor}::text='true'
 where p.owner_id=${owner} and p.audience ? ${actor} order by p.updated_at desc`)
  ).rows;
}
export async function sourceNotices(db: Database, owner: string) {
  return (
    await db.execute<{ id: string; name: string; at: string; excerpt: string }>(
      sql`select c.id,c.name,c.noticed_at as at,left(c.reading,360) excerpt from studio_connector c join work_preference w on c.owner_id=w.owner_id and w.proactive where c.owner_id=${owner} and c.enabled and c.state='ready' and c.observe and c.noticed_at is not null order by c.noticed_at desc limit 8`,
    )
  ).rows.map((r) => ({ ...r, at: new Date(r.at) }));
}
export async function opportunities(db: Database, owner: string) {
  return (
    await db.execute<{
      id: string;
      kind: 'failure' | 'routine';
      title: string;
      task: string;
      objective: string;
      agent: string;
    }>(sql`select w.id,w.kind,t.title,t.id task,t.objective,t.agent_id agent from work_opportunity w join task t on t.owner_id=w.owner_id and t.id=w.task_id
 where w.owner_id=${owner} order by w.created_at desc limit 4`)
  ).rows;
}

export function apiBundles(db: Database, owner: string) {
  return {
    async list() {
      return (
        await db.execute<{ name: string; id: string; definition: unknown }>(
          sql`select id,name,definition from api_bundle where owner_id=${owner} order by name`,
        )
      ).rows;
    },
    async remove(id: string) {
      return !!(await db.execute(sql`delete from api_bundle where owner_id=${owner} and id=${id}`)).rowCount;
    },
    async save(name: string, definition: unknown) {
      return db.transaction(async (tx) => {
        await tx.execute(sql`select from workspace where owner_id=${owner} for update`);
        return !!(
          await tx.execute(
            sql`insert into api_bundle(owner_id,name,definition) select ${owner},${name},${JSON.stringify(definition)}::jsonb where (select count(*) from api_bundle where owner_id=${owner})<12 on conflict do nothing`,
          )
        ).rowCount;
      });
    },
    async reserve(target: string, method: string, digest: string) {
      return (
        await db.execute<{
          id: string;
        }>(sql`insert into action_receipt(owner_id,subject,seq,target,operation,digest,state)
 select ${owner},gen_random_uuid(),0,${target},${method},${digest},'pending' where (select count(*) from action_receipt where owner_id=${owner} and created_at>now()-interval '1 minute')<15 returning id`)
      ).rows[0]?.id;
    },
    async consume(id: string, digest: string) {
      return !!(
        await db.execute(
          sql`update action_receipt set state='uncertain' where owner_id=${owner} and id=${id} and digest=${digest} and state='pending' and created_at>now()-interval '60 seconds'`,
        )
      ).rowCount;
    },
    async finish(id: string) {
      await db.execute(sql`update action_receipt set state='verified' where owner_id=${owner} and id=${id}`);
    },
  };
}

export async function evaluateTrial(db: Database) {
  if (!process.env.OVERDOT_EMBEDDING_PORT) return false;
  const [row] = (
    await db.execute<{
      id: string;
      expected: string;
      before: string;
      after: string;
    }>(sql`select r.id,r.expected,left(a.reply,1200) as before,left(b.reply,1200) as after
 from skill_trial r join task t on t.id=r.baseline and t.owner_id=r.owner_id and t.state='completed'
 join task n on n.id=r.candidate and n.owner_id=r.owner_id and n.state='completed'
 join task_attempt a on a.task_id=r.baseline and a.number=t.attempt_count
 join task_attempt b on b.task_id=r.candidate and b.number=n.attempt_count
 where r.expected not like '@trial %' and r.semantic_scores is null and r.suite is not null and length(a.reply)>0 and length(b.reply)>0
 order by r.created_at limit 1`)
  ).rows;
  if (!row) return false;
  const [target, before, after] = await embed([row.expected, row.before, row.after].map((s) => 'query: ' + s));
  if (!target || !before || !after) return false;
  const score = (v: number[]) =>
    Math.max(
      0,
      Math.min(
        1,
        v.reduce((sum, n, i) => sum + n * target[i]!, 0),
      ),
    );
  return !!(
    await db.execute(
      sql`update skill_trial set semantic_scores=array[${score(before)},${score(after)}]::real[] where id=${row.id} and semantic_scores is null`,
    )
  ).rowCount;
}
