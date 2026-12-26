import { sql } from 'drizzle-orm';
import type { TaskPolicy } from '@overdot/core';
import type { Database } from './database';
import type { TaskTransaction, TaskRow } from './task-storage';
import { lockWorkspaceManager } from './workspace-authority';

export async function policies(db: Database, owner: string, actor: string, change?: TaskPolicy) {
  return db.transaction(async (tx) => {
    if (!(await lockWorkspaceManager(tx, owner, actor))) return;
    if (change) {
      const { scope, target, limits, revision } = change;
      if (
        scope === 'workspace'
          ? target !== 'workspace'
          : target === 'workspace' ||
            !(
              await tx.execute(
                sql`select from ${scope === 'agent' ? sql`agent` : scope === 'project' ? sql`project` : sql`task`} where owner_id=${owner} and id=${target}`,
              )
            ).rowCount
      )
        return;
      const data = JSON.stringify(limits);
      const result =
        revision === 0
          ? await tx.execute(
              sql`insert into task_policy values(${owner},${scope},${target.toLowerCase()},1,${data}::jsonb) on conflict do nothing`,
            )
          : await tx.execute(
              sql`update task_policy set limits=${data}::jsonb,revision=revision+1 where owner_id=${owner} and scope=${scope} and target=${target.toLowerCase()} and revision=${revision}`,
            );
      if (!result.rowCount) return;
    }
    return (
      await tx.execute<TaskPolicy>(
        sql`select scope,target,revision,limits from task_policy where owner_id=${owner} order by scope,target`,
      )
    ).rows;
  });
}
export async function taskLimits(tx: TaskTransaction, task: TaskRow) {
  const { rows } =
    await tx.execute<TaskPolicy>(sql`select limits from task_policy where owner_id=${task.ownerId} and
 ((scope='workspace') or (scope='agent' and target=${task.agentId}) or (scope='project' and target=${task.projectId}) or (scope='task' and target=${task.id}))`);
  const min = (k: keyof TaskPolicy['limits']) => Math.min(...rows.map((r) => r.limits[k] ?? Infinity));
  return {
    requests: min('requests'),
    minutes: min('minutes'),
    children: min('children'),
    tools: min('tools'),
    retries: min('retries'),
    tokens: Math.min(
      min('tokens'),
      ...rows.map(({ limits: l }) => (l.cents && l.rate ? (l.cents * 10000) / l.rate : Infinity)),
    ),
  };
}
export async function taskRequestAllowed(tx: TaskTransaction, task: TaskRow) {
  const limits = await taskLimits(tx, task);
  if (!Number.isFinite(limits.requests) && !Number.isFinite(limits.tokens)) return true;
  const [used] = (
    await tx.execute<{
      requests: number;
      tokens: number;
      missing: boolean;
    }>(sql`select coalesce(sum(model_requests),0)::int requests,
 coalesce(sum((usage->>'inputTokens')::numeric+(usage->>'outputTokens')::numeric),0)::float8 tokens,
 bool_or(number<>${task.attemptCount} and model_requests>0 and (usage->>'inputTokens' is null or usage->>'outputTokens' is null)) missing
 from task_attempt where task_id=${task.id}`)
  ).rows;
  return (
    !!used &&
    used.requests < limits.requests &&
    used.tokens < limits.tokens &&
    !(used.missing && Number.isFinite(limits.tokens))
  );
}
