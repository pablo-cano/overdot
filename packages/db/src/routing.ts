import { sql } from 'drizzle-orm';
import {
  assessReply,
  chooseObservedModel,
  type AgentModel,
  type ModelPermission,
  type RoutingPolicy,
} from '@overdot/core';
import type { TaskTransaction } from './task-storage';

export async function routeText(
  tx: TaskTransaction,
  owner: string,
  agentId: string,
  project: string | null,
  locale: string,
  agent: AgentModel & { instructions: string; skills: unknown },
  permits: ModelPermission,
) {
  if (!agent.model || agent.provider === 'deterministic') return;
  const { rows } = await tx.execute<{
    policy: RoutingPolicy;
  }>(sql`select limits->'routing' policy from task_policy
 where owner_id=${owner} and limits ? 'routing' and
 ((scope='agent' and target=${agentId}) or (scope='project' and target=${project})) order by scope for share`);
  const policy = rows[0]?.policy;
  if (
    !policy ||
    policy.mode === 'manual' ||
    !policy.candidate ||
    rows.some(
      (r) =>
        r.policy.mode !== policy.mode ||
        r.policy.candidate !== policy.candidate ||
        r.policy.currentRate !== policy.currentRate ||
        r.policy.candidateRate !== policy.candidateRate,
    )
  )
    return;
  if (!permits({ ...agent, model: policy.candidate })) return;
  const { rows: samples } = await tx.execute<{
    model: string;
    caseId: string;
    ms: number;
    tokens: number | null;
    reply: string;
    expected: string;
    forbidden: string;
  }>(sql`
  select t.model,e.case_id::text||'/'||e.revision::text "caseId",extract(epoch from a.finished_at-a.started_at)*1000::float8 ms,
  case when a.model_requests=1 then (a.usage->>'inputTokens')::int+(a.usage->>'outputTokens')::int end tokens,
  a.reply,c.sample->>'expected' expected,c.sample->>'forbidden' forbidden
  from case_execution e join task t on t.id=e.task_id and t.owner_id=e.owner_id
  join task_attempt a on a.task_id=t.id and a.number=1
  join learning_case c on c.owner_id=e.owner_id and c.id=e.case_id and c.revision=e.revision
  where e.owner_id=${owner} and t.agent_id=${agentId} and t.provider=${agent.provider} and t.model in (${agent.model},${policy.candidate})
  and t.locale=${locale} and t.project_id is not distinct from ${project}::uuid and t.instructions=${agent.instructions}
  and t.skill_snapshot=${JSON.stringify(agent.skills)}::jsonb and t.reasoning_effort is not distinct from ${agent.reasoningEffort ?? null}
  and t.state='completed' and t.attempt_count=1 and a.model_requests>0 and a.reply is not null
  and t.created_at>=now()-interval '90 days'
  order by t.created_at desc,t.id limit 120`);
  return {
    original: agent.model,
    ...chooseObservedModel(
      agent.model,
      policy,
      samples.map((s) => {
        const verdict=assessReply(s.reply,s.expected,s.forbidden??'');
        return {...s,pass:verdict.unknown||!s.reply.trim()?null:verdict.pass};
      }),
    ),
  };
}
