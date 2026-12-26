import {
  allocateReferences,
  type ContextPolicy,
  type KnowledgeReference,
  type SelectionSummary,
} from '@overdot/core';
import { sql } from 'drizzle-orm';
import type { Database } from './database';
import type { TaskTransaction } from './task-storage';

export async function policyFor(db: Database | TaskTransaction, owner: string, project: string, lock = false) {
  const [row] = (
    await db.execute<{ policy: ContextPolicy | null }>(sql`select reference_policy policy from project
 where owner_id=${owner} and id=${project} ${lock ? sql`for share` : sql``}`)
  ).rows;
  if (row) return row.policy ?? { project, version: 0, limit: 24000, rules: [] };
}
export async function setPolicy(db: Database, owner: string, policy: ContextPolicy) {
  return db.transaction(async (tx) => {
    const rules = JSON.stringify(policy.rules);
    const result =
      await tx.execute(sql`update project set reference_policy=${JSON.stringify({ ...policy, version: policy.version + 1 })}::jsonb
    where owner_id=${owner} and id=${policy.project} and coalesce((reference_policy->>'version')::int,0)=${policy.version}
    and not exists(select from jsonb_to_recordset(${rules}::jsonb) r(id uuid,version int) where not exists(
      select from knowledge_entry k where k.id=r.id and k.version=r.version and k.owner_id=${owner} and k.project_id=${policy.project}))`);
    return !!result.rowCount;
  });
}
export async function selectReferences(
  db: Database | TaskTransaction,
  scope: { projectId: string | null; ownerId: string },
  matches: KnowledgeReference[],
  report?: (value: SelectionSummary) => Promise<void>,
) {
  if (!scope.projectId) return [];
  const policy = await policyFor(db, scope.ownerId, scope.projectId);
  if (!policy) return [];
  const pinned = (
    await db.execute<KnowledgeReference>(sql`select k.id,k.title,k.source,k.kind,k.version,left(k.body,800) excerpt
 from knowledge_entry k join jsonb_to_recordset(${JSON.stringify(policy.rules)}::jsonb) r(id uuid,version int,mode text) on r.id=k.id
 where k.owner_id=${scope.ownerId} and k.project_id=${scope.projectId} and r.mode='prefer' order by k.id`)
  ).rows;
  const refs = allocateReferences(
    [...pinned, ...matches.filter((m) => !pinned.some((p) => p.id === m.id))],
    policy,
  );
  await report?.(refs.summary);
  return refs.selected;
}
export async function projectPolicy(db: Database, owner: string, project: string) {
  const policy = await policyFor(db, owner, project);
  if (!policy) return;
  const notes = (
    await db.execute<{
      id: string;
      title: string;
      version: number;
    }>(sql`select id,title,version from knowledge_entry where owner_id=${owner} and project_id=${project}
 order by (id in(select (x->>'id')::uuid from jsonb_array_elements(${JSON.stringify(policy.rules)}::jsonb) x)) desc,updated_at desc limit 48`)
  ).rows;
  return { policy, notes };
}
type SummaryRow = {
  id: string;
  attempt: number;
  instructions: boolean;
  skills: string[];
  files: number;
  requests: number;
  selection: SelectionSummary | null;
  pages: { pages: number[]; omitted?: number[] }[] | null;
};
export async function inspection(db: Database, owner: string, kind: 'chat' | 'task', id: string) {
  const cols = sql`length(t.instructions)>0 instructions,array(select (s->>'name')||' v'||(s->>'revision') from jsonb_array_elements(t.skill_snapshot) s) skills,jsonb_array_length(t.attachment_ids) files`;
  return (
    await db.execute<SummaryRow>(
      kind === 'chat'
        ? sql`select t.id,1 attempt,${cols},t.model_requests requests,t.selection,t.document_pages pages from conversation_turn t join conversation c on c.id=t.conversation_id
 where c.owner_id=${owner} and c.id=${id} order by t.created_at desc limit 12`
        : sql`select t.id,a.number attempt,${cols},a.model_requests requests,a.selection,a.document_pages pages from task t join task_attempt a on a.task_id=t.id
 where t.owner_id=${owner} and t.id=${id} order by a.number desc`,
    )
  ).rows;
}
