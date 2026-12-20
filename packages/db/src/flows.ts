import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import {
  type FlowAction,
  type ModelPermission,
  type Locale,
  type ApiError,
  permitsModel,
  type CatalogModel,
} from '@overdot/core';
import type { Database } from './database';
import { enqueueTask } from './tasks';
import { effectiveAccountModels } from './model-control';
import type { TaskTransaction } from './task-storage';

type Plan = Extract<FlowAction, { action: 'chain' }>['steps'];
const isolated = { toolLimit: 1, maxChildren: 0, isolated: true };
class Denied extends Error {
  constructor(readonly reason: ApiError) {
    super(reason);
  }
}
type Chain = {
  id: string;
  owner: string;
  agent: string;
  plan: Plan;
  position: number;
  task: string;
  reply: string;
  state: string;
  locale: Locale;
  held: boolean;
  revision: number;
  direction: string;
  status: 'waiting' | 'running' | 'done' | 'failed' | 'stopped';
};
const candidate = sql`select w.id,w.owner_id as owner,w.agent_id as agent,w.plan,w.position,w.status,w.held,w.revision,w.direction,t.id as task,t.state,t.locale,a.reply
 from work_chain w join task t on t.owner_id=w.owner_id and t.id=w.current_task left join task_attempt a on a.task_id=t.id and a.number=t.attempt_count`;
async function advance(tx: TaskTransaction, run: Chain, permit: ModelPermission, approval?: boolean) {
  const step = run.plan[run.position + 1];
  let status = 'done',
    task = run.task;
  if (approval === false) status = 'stopped';
  else if (run.state !== 'completed' || !run.reply) status = 'failed';
  else if (step) {
    const hit = !step.when || run.reply.toLowerCase().includes(step.when.toLowerCase());
    const objective = hit ? step.prompt : step.otherwise;
    if (!objective) status = 'stopped';
    else if (step.review && approval !== true) status = 'waiting';
    else {
      const next = await enqueueTask(
        tx,
        run.owner,
        {
          requestId: randomUUID(),
          objective: run.direction || objective,
          agentId: run.agent,
          locale: run.locale,
          eventData: { previousResult: run.reply.slice(0, 4000) },
        },
        permit,
        isolated,
      );
      if ('error' in next) status = 'failed';
      else {
        status = 'running';
        task = next.id;
      }
    }
  }
  await tx.execute(sql`update work_chain set revision=revision+1,held=false,direction=case when ${status}='waiting' then direction else '' end,status=${status},current_task=${task},position=position+${task === run.task ? 0 : 1},
 history=case when ${status}='waiting' then history else history||jsonb_build_array(current_task) end where id=${run.id}`);
}
export async function advanceFlow(db: Database, available: (owner: string) => readonly CatalogModel[]) {
  return db.transaction(async (tx) => {
    const [run] = (
      await tx.execute<Chain>(
        sql`${candidate} where w.status='running' and (not w.held or t.state<>'completed') and t.state in ('completed','cancelled','failed') order by w.created_at limit 1 for update of w skip locked`,
      )
    ).rows;
    if (!run) return false;
    const models = await effectiveAccountModels(tx, run.owner, available(run.owner));
    await advance(tx, run, (choice) => permitsModel(choice, models));
    return true;
  });
}
export async function startFlow(
  db: Database,
  owner: string,
  action: FlowAction,
  locale: Locale,
  permit: ModelPermission,
): Promise<{ id: string } | ApiError> {
  try {
    return await db.transaction(async (tx) => {
      await tx.execute(sql`select 1 from workspace where owner_id=${owner} for no key update`);
      const id = action.id;
      if (action.action === 'supervise') {
        const updated = await tx.execute(sql`update work_chain set held=${action.held}, direction=${action.direction}, revision=revision+1
          where owner_id=${owner} and id=${id} and current_task=${action.task} and revision=${action.revision}
          and status in ('waiting','running') and position+1<jsonb_array_length(plan)`);
        return updated.rowCount ? { id } : 'revisionConflict' as const;
      }
      if (action.action === 'decision') {
        const [run] = (
          await tx.execute<Chain>(
            sql`${candidate} where w.owner_id=${owner} and w.id=${id} and w.current_task=${action.task} and w.status='waiting' and not w.held and w.revision=${action.revision} for update of w`,
          )
        ).rows;
        if (!run) return 'revisionConflict' as const;
        await advance(tx, run, permit, action.approve);
        return { id };
      }
      if (action.action === 'retry') {
        const [item] = (
          await tx.execute<{ url: string; agent: string; objective: string }>(
            sql`select i.url,t.agent_id as agent,g.objective from research_item i join research_group g on g.id=i.group_id join task t on t.id=i.task_id and t.owner_id=g.owner_id where g.owner_id=${owner} and g.id=${id} and i.task_id=${action.task} and (t.state in ('failed','cancelled') or (t.state='completed' and (t.research_ledger->0->>'state') is distinct from 'retrieved')) for update of i`,
          )
        ).rows;
        if (!item) return 'revisionConflict' as const;
        const result = await enqueueTask(
          tx,
          owner,
          {
            requestId: randomUUID(),
            agentId: item.agent,
            objective: item.objective,
            researchUrls: [item.url],
            locale,
          },
          permit,
          isolated,
        );
        if ('error' in result) return result.error;
        await tx.execute(
          sql`update research_item set task_id=${result.id} where group_id=${id} and task_id=${action.task}`,
        );
        return { id };
      }
      if (
        (
          await tx.execute(
            sql`select 1 from task where owner_id=${owner} and request_id=${id} union all select 1 from work_chain where id=${id} union all select 1 from research_group where id=${id}`,
          )
        ).rowCount
      )
        return 'idempotencyConflict' as const;
      const base = { agentId: action.agent, locale, requestId: id };
      if (action.action === 'batch') {
        await tx.execute(
          sql`insert into research_group(id,owner_id,objective) values(${id},${owner},${action.objective})`,
        );
        for (const url of action.urls) {
          const task = await enqueueTask(
            tx,
            owner,
            { ...base, requestId: randomUUID(), objective: action.objective, researchUrls: [url] },
            permit,
            isolated,
          );
          if ('error' in task) throw new Denied(task.error);
          await tx.execute(
            sql`insert into research_item(group_id,url,task_id) values(${id},${url},${task.id})`,
          );
        }
        return { id };
      }
      const first = await enqueueTask(
        tx,
        owner,
        { ...base, objective: action.action === 'dryRun' ? action.objective : action.steps[0]!.prompt },
        permit,
        { ...isolated, preview: action.action === 'dryRun' ? action.draft : undefined },
      );
      if ('error' in first) return first.error;
      if (action.action === 'dryRun') return { id: first.id };
      await tx.execute(
        sql`insert into work_chain(id,owner_id,agent_id,plan,current_task,status) values(${id},${owner},${action.agent},${JSON.stringify(action.steps)}::jsonb,${first.id},'running')`,
      );
      return { id };
    });
  } catch (e) {
    if (e instanceof Denied) return e.reason;
    throw e;
  }
}
export async function decisionView(db: Database, owner: string) {
  const [activity] = (await db.execute<{ completed: number; failed: number; active: number }>(sql`
    select count(*) filter(where state='completed')::int completed,
    count(*) filter(where state='failed')::int failed,
    count(*) filter(where state='running')::int active
    from task where owner_id=${owner} and (state='running' or finished_at>=now()-interval '24 hours')`)).rows;
  const decisions = (await db.execute<Chain & { history: string[] }>(sql`
    select q.*,w.history from (${candidate} where w.owner_id=${owner} and (w.held or w.status='waiting')) q
    join work_chain w on w.id=q.id order by w.created_at`)).rows;
  return { activity: activity!, decisions };
}

export async function flowView(db: Database, owner: string) {
  const chains = (
    await db.execute<Chain & { history: string[] }>(
      sql`select q.*,w.history from (${candidate} where w.owner_id=${owner}) q join work_chain w on w.id=q.id order by (q.held or q.status='waiting') desc,(q.status='running') desc,w.created_at desc limit 60`,
    )
  ).rows;
  const batches = (
    await db.execute<{
      id: string;
      task: string;
      objective: string;
      url: string;
      source: string;
      state: import('@overdot/core').TaskState;
      reply: string;
      ok: boolean;
    }>(sql`with recent as (select * from research_group where owner_id=${owner} order by created_at desc limit 8)
 select g.id,t.id task,g.objective,i.url,coalesce(t.research_ledger->0->'content'->>'finalUrl',i.url) source,t.state,left(a.reply,1200) reply,coalesce(t.research_ledger->0->>'state'='retrieved',false) ok from recent g join research_item i on g.id=i.group_id join task t on t.id=i.task_id and t.owner_id=g.owner_id left join task_attempt a on a.task_id=t.id and a.number=t.attempt_count order by g.created_at desc,g.id,i.url`)
  ).rows;
  return { chains, batches };
}
