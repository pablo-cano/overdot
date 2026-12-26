import { sql } from 'drizzle-orm';
import type { TaskPolicy } from '@overdot/core';
import type { Database } from './database';
import type { TaskTransaction, TaskRow } from './task-storage';
import { lockWorkspaceManager } from './workspace-authority';

export async function policies(db: Database, owner: string, actor: string, change?: TaskPolicy) {
  return db.transaction(async (tx) => {
    if (!(await lockWorkspaceManager(tx, owner, actor))) return;
    if (change) {
      await tx.execute(sql`select 1 from workspace where owner_id=${owner} for no key update`);
      const { scope, target, limits, revision } = change;
      if(limits.routing&&!['agent','project'].includes(scope))return;
      if (
        scope === 'workspace'
          ? target !== 'workspace'
          : target === 'workspace' ||
            !(
              await tx.execute(
                sql`select from ${scope === 'agent' ? sql`agent` : scope === 'project' ? sql`project` : scope === 'workflow' ? sql`work_chain` : scope === 'blueprint' ? sql`workflow_blueprint` : scope === 'application' ? sql`external_app` : sql`task`} where owner_id=${owner} and id=${target}`,
              )
            ).rowCount
      )
        return;
      if (limits.slots && !['workspace', 'project', 'agent'].includes(scope)) return;
      if ((limits.quorum || limits.voteMinutes) && (actor === owner || scope !== 'workspace')) return;
      const previous =
        scope === 'workspace' && actor !== owner
          ? (
              await tx.execute<TaskPolicy>(
                sql`select limits from task_policy where owner_id=${owner} and scope='workspace' for update`,
              )
            ).rows[0]?.limits
          : undefined;
      const data = JSON.stringify(limits);
      const result =
        revision === 0
          ? await tx.execute(
              sql`insert into task_policy(owner_id,scope,target,revision,limits) values(${owner},${scope},${target.toLowerCase()},1,${data}::jsonb) on conflict do nothing`,
            )
          : await tx.execute(
              sql`update task_policy set reserved=case when ${limits.sharedRequests === undefined} then 0 else reserved end,limits=${data}::jsonb,revision=revision+1 where owner_id=${owner} and scope=${scope} and target=${target.toLowerCase()} and revision=${revision}`,
            );
      if (!result.rowCount) return;
      if (
        scope === 'workspace' &&
        actor !== owner &&
        (previous?.quorum !== limits.quorum || previous?.voteMinutes !== limits.voteMinutes)
      ) {
        await tx.execute(sql`update work_chain set revision=revision+1,quorum=greatest(quorum,${limits.quorum ?? 1})
          where owner_id=${owner} and coordinator is not null and status in ('waiting','running')`);
      }
    }
    return (
      await tx.execute<TaskPolicy>(
        sql`select scope,target,revision,limits,reserved from task_policy where owner_id=${owner} order by scope,target`,
      )
    ).rows;
  });
}
export async function taskLimits(tx: TaskTransaction, task: TaskRow, lock = false) {
  const { rows } =
    await tx.execute<TaskPolicy>(sql`select scope,target,revision,limits,reserved from task_policy p where owner_id=${task.ownerId} and
 ((scope='workspace') or (scope='agent' and target=${task.agentId}) or (scope='project' and target=${task.projectId}) or (scope='task' and target=${task.id})
 or (scope in ('workflow','blueprint') and exists(select from work_chain w where w.owner_id=p.owner_id and w.current_task=${task.id}
   and p.target=case when p.scope='workflow' then w.id::text else w.blueprint_id::text end))
 or (scope='application' and exists(select from external_action e where e.app::text=p.target and
   ((e.operation='create_task' and e.resource=${task.id}) or (e.operation in ('start_workflow','run_blueprint') and exists(
     select from work_chain w where w.owner_id=p.owner_id and w.id=e.resource and w.current_task=${task.id}))))))
 order by scope,target ${lock ? sql`for update` : sql``}`);
  const min = (k: Exclude<keyof TaskPolicy['limits'],'routing'>) => Math.min(...rows.map((r) => r.limits[k] ?? Infinity));
  return {
    rows,
    requests: min('requests'),
    minutes: min('minutes'),
    children: min('children'),
    tools: min('tools'),
    retries: min('retries'),
    recoveries: min('recoveries'),
    inputTokens: min('inputTokens'),
    outputTokens: min('outputTokens'),
    tokens: Math.min(
      min('tokens'),
      ...rows.map(({ limits: l }) => (l.cents && l.rate ? (l.cents * 10000) / l.rate : Infinity)),
    ),
  };
}

export async function taskRequestAllowed(tx: TaskTransaction, task: TaskRow) {
  const limits = await taskLimits(tx, task, true);
  const metered = [limits.inputTokens, limits.outputTokens, limits.tokens].some(Number.isFinite);
  const shared = limits.rows.filter((r) => r.limits.sharedRequests !== undefined);
  const [used] =
    metered || Number.isFinite(limits.requests)
      ? (
          await tx.execute<{
            requests: number;
            input: number;
            output: number;
            missing: boolean;
          }>(sql`select coalesce(sum(model_requests),0)::int requests,
 coalesce(sum((usage->>'inputTokens')::numeric),0)::float8 input,
 coalesce(sum((usage->>'outputTokens')::numeric),0)::float8 output,
 bool_or(number<>${task.attemptCount} and model_requests>0 and (usage->>'inputTokens' is null or usage->>'outputTokens' is null)) missing
 from task_attempt where task_id=${task.id}`)
        ).rows
      : [{ requests: 0, input: 0, output: 0, missing: false }];
  const reason = shared.some((r) => r.reserved! >= r.limits.sharedRequests!)
    ? 'sharedRequests'
    : !used || used.requests >= limits.requests
      ? 'requests'
      : used.missing && metered
        ? 'unknown'
        : used.input >= limits.inputTokens
          ? 'inputTokens'
          : used.output >= limits.outputTokens
            ? 'outputTokens'
            : used.input + used.output >= limits.tokens
              ? 'tokens'
              : null;
  if (limits.rows.length)
    await tx.execute(
      sql`update task set admission=${JSON.stringify({ reason, rules: limits.rows.map(({ scope, target, revision }) => ({ scope, target, revision })) })}::jsonb where id=${task.id} and owner_id=${task.ownerId}`,
    );
  if (reason) return;
  return async () => {
    for (const rule of shared)
      await tx.execute(
        sql`update task_policy set reserved=reserved+1 where owner_id=${task.ownerId} and scope=${rule.scope} and target=${rule.target}`,
      );
  };
}
