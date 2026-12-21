import { sql } from 'drizzle-orm';
import type { Database } from './database';

type Totals = {
  id: string | null;
  name: string | null;
  provider: string | null;
  model: string | null;
  requests: number;
  records: number;
  calls: number | null;
  aggregates: number;
  missing: number;
  inputTokens: number | null;
  outputTokens: number | null;
  cachedInputTokens: number | null;
  reasoningTokens: number | null;
};

export async function consumption(db: Database, days: 7 | 30 | 90, scope: { owner: string } | { installation: true }) {
  const local = 'owner' in scope;
  const owner = local ? scope.owner : null;
  const range = sql`now() - make_interval(days => ${days}::integer)`;
  const rows = await db.execute<Totals>(sql`
    with records as (
      select c.agent_id, r.provider, r.model, r.model_requests requests, r.usage
      from conversation_turn r join conversation c on c.id=r.conversation_id
      where ${local ? sql`c.owner_id=${owner}` : sql`true`}
        and coalesce(r.started_at,r.created_at)>=${range} and r.model_requests>0
      union all
      select t.agent_id, t.provider, t.model, a.model_requests, a.usage
      from task_attempt a join task t on t.id=a.task_id
      where ${local ? sql`t.owner_id=${owner}` : sql`true`}
        and a.started_at>=${range} and a.model_requests>0 and t.coding_budget is null
      union all
      select t.agent_id, t.provider, t.model, 1, r.usage
      from coding_model_request r join task t on t.id=r.task_id
      where ${local ? sql`t.owner_id=${owner}` : sql`true`}
        and r.started_at>=${range} and t.coding_budget is not null
    )
    select ${local ? sql`r.agent_id id, a.name, r.provider, r.model` : sql`null id, null as name, null as provider, null as model`},
      sum(requests)::float8 requests,
      count(*)::float8 records,
      sum((usage->>'calls')::int)::float8 calls,
      count(*) filter(where requests>1 and (usage->>'inputTokens' is not null or usage->>'outputTokens' is not null))::float8 aggregates,
      (count(*)-count(*) filter(where usage->>'inputTokens' is not null and usage->>'outputTokens' is not null))::float8 missing,
      sum((usage->>'inputTokens')::numeric)::float8 "inputTokens",
      sum((usage->>'outputTokens')::numeric)::float8 "outputTokens",
      sum((usage->>'cachedInputTokens')::numeric)::float8 "cachedInputTokens",
      sum((usage->>'reasoningTokens')::numeric)::float8 "reasoningTokens"
    from records r
    ${local ? sql`left join agent a on a.id=r.agent_id and a.owner_id=${owner}
      group by r.agent_id, a.name, r.provider, r.model order by requests desc, a.name, r.agent_id` : sql`having count(*)>0`}
  `);
  return rows.rows;
}
