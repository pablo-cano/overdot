import type { TaskCapacity } from '@overdot/core';
import { sql } from 'drizzle-orm';
import type { TaskTransaction } from './task-storage';

export async function nextAdmittedTask(tx: TaskTransaction, capacity: TaskCapacity, lane: 'agent' | 'coding', onlyTaskId?: string, permitLiveCoding = false) {
  await tx.execute(sql`select pg_advisory_xact_lock(331322610, 6)`);
  const { rows } = await tx.execute<{ id: string }>(sql`
    with active as materialized (
      select id, owner_id, agent_id, project_id, parent_id, provider, coding_repository_id from task
      where state in ('running', 'cancel_requested') and lease_until > statement_timestamp()
    ), by_owner as (select owner_id, count(*) as slots from active group by owner_id),
    by_agent as (select agent_id, count(*) as slots from active group by agent_id),
    by_parent as (select parent_id, count(*) as slots from active where parent_id is not null group by parent_id)
    , eligible as materialized (
    select queued.id,queued.owner_id,coalesce(by_owner.slots,0) slots,queued.available_at,queued.created_at
    from task queued
    left join by_owner on by_owner.owner_id = queued.owner_id
    left join by_agent on by_agent.agent_id = queued.agent_id
    left join by_parent on by_parent.parent_id = queued.parent_id
    where (select count(*) from active) < ${capacity.global}
      and (not queued.rehearsal or not exists(
        select from case_execution e join evaluation_budget b using(owner_id,suite)
        where e.task_id=queued.id and b.parallelism<=(
          select count(*) from active a join case_execution x on x.task_id=a.id
          where x.owner_id=b.owner_id and x.suite=b.suite)))
      and not exists(select from task_policy p where p.owner_id=queued.owner_id and p.limits ? 'slots' and
        ((p.scope='workspace' and coalesce(by_owner.slots,0)>=(p.limits->>'slots')::int)
        or (p.scope='agent' and p.target=queued.agent_id::text and coalesce(by_agent.slots,0)>=(p.limits->>'slots')::int)
        or (p.scope='project' and p.target=queued.project_id::text and (select count(*) from active where project_id=queued.project_id and owner_id=queued.owner_id)>=(p.limits->>'slots')::int)))
      and (queued.coding_repository_id is not null) = ${lane === 'coding'}
      and (${lane !== 'coding'} or queued.provider = 'deterministic' or (queued.provider = 'openai' and ${permitLiveCoding}))
      and (${onlyTaskId ?? null}::uuid is null or queued.id = ${onlyTaskId ?? null}::uuid)
      and (${lane !== 'coding'} or not exists (select 1 from active where coding_repository_id is not null))
      and (queued.provider = 'deterministic' or (select count(*) from active where provider <> 'deterministic') < ${capacity.openai})
      and coalesce(by_owner.slots, 0) < ${capacity.account}
      and coalesce(by_agent.slots, 0) < ${capacity.agent}
      and coalesce(by_parent.slots, 0) < ${capacity.parent}
      and (queued.state in ('queued', 'retry_wait') or (queued.scheduled_for is not null and queued.attempt_count = 0 and queued.state::text = 'scheduled'))
      and queued.available_at <= statement_timestamp()
      and (queued.deadline_at is null or queued.deadline_at > statement_timestamp())
    ), selected as (
      select distinct on (owner_id) owner_id,slots,available_at,created_at,id
      from eligible order by owner_id,available_at,created_at,id
    )
    select queued.id from task queued join eligible e on queued.id=e.id join selected s on s.owner_id=e.owner_id
    where queued.state in ('queued','retry_wait','scheduled') and queued.available_at<=statement_timestamp()
    order by s.slots,s.available_at,s.created_at,s.id,
      (queued.available_at<=statement_timestamp()-interval '15 minutes') desc,
      case when queued.available_at<=statement_timestamp()-interval '15 minutes' then queued.available_at end,
      queued.priority desc,coalesce(queued.queue_rank,(extract(epoch from queued.available_at)*1000000)::bigint),
      queued.created_at,queued.id
    limit 1 for update of queued skip locked
  `);
  return rows[0]?.id;
}
