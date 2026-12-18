import { projectAccessSchema, type ProjectGrant, type ProjectPin, type KnowledgeReference } from '@overdot/core';
import { protectedPath, type ReviewPolicy } from '@overdot/core/trust';
import { sql } from 'drizzle-orm';
import type { Database } from './database';
import type { TaskTransaction } from './task-storage';
import { lockWorkspaceManager } from './workspace-authority';
import type { ProjectReferenceScope } from './knowledge';

const current = sql`r.enabled and r.snapshot is not null and c.enabled and c.status='ready'
  and c.approved @> jsonb_build_array(r.github_source->'repository'->'id')
  and c.granted @> jsonb_build_array(r.github_source->'repository'->'id')
  and c.catalog @> jsonb_build_array(r.github_source->'repository')`;

function allowed(path: string, policy: ReviewPolicy | null) {
  return (
    !protectedPath(path, policy) &&
    !/(^|\/)(?:\.env[^/]*|\.npmrc|\.netrc|id_rsa|id_ed25519|credentials[^/]*|secrets?[^/]*|[^/]+\.(?:pem|p12|pfx|key))$/iu.test(
      path,
    )
  );
}

type Pin = ProjectPin & { policy: ReviewPolicy | null };
async function pins(db: Database | TaskTransaction, ownerId: string, id?: string): Promise<ProjectPin[]> {
  const { rows } = await db.execute<Pin>(sql`select r.id,r.name,r.branch,r.revision,r.verification_policy as policy,
    (select jsonb_agg(f->>'path' order by f->>'path') from jsonb_array_elements(r.snapshot) f) paths
    from coding_repository r join github_connection c on c.owner_id=r.owner_id and c.id=r.github_connection_id
    where r.owner_id=${ownerId} and ${current}
    ${id ? sql`and r.id=${id}` : sql``} order by r.created_at desc limit 8 ${id ? sql`for share of c,r` : sql``}`);
  return rows
    .map(({ policy, paths, ...pin }) => ({ ...pin, paths: paths.filter((path) => allowed(path, policy)) }))
    .filter((pin) => pin.paths.length);
}

export function projectAccess(db: Database, ownerId: string) {
  return {
    async hasProjectSources() { return (await pins(db, ownerId)).length > 0; },
    async settings(projectId: string, manage: boolean) {
      const { rows: grants } =
        await db.execute<ProjectGrant>(sql`select a.agent_id as "agentId",a.repository_id as "repositoryId",
       a.provider,a.grant_id as previous,a.paths,r.name,r.revision
       from project_repository_access a join coding_repository r on r.owner_id=a.owner_id and r.id=a.repository_id
       where a.owner_id=${ownerId} and a.project_id=${projectId} order by a.granted_at`);
      return { grants, pins: manage ? await pins(db, ownerId) : [] };
    },
    async forAgent(agentId: string) {
      return (
        await db.execute<{ id: string; name: string }>(sql`select p.id,p.name from project p
       join project_agent a on a.owner_id=p.owner_id and a.project_id=p.id
       where p.owner_id=${ownerId} and a.agent_id=${agentId} order by p.name`)
      ).rows;
    },
    async change(actor: string, projectId: string, raw: unknown) {
      const result = projectAccessSchema.safeParse(raw);
      if (!result.success) return 'invalid' as const;
      const input = result.data;
      return db.transaction(async (tx) => {
        if (!(await lockWorkspaceManager(tx, ownerId, actor))) return 'forbidden' as const;
        const {
          rows: [agent],
        } = await tx.execute<{
          provider: string;
          knowledge: boolean;
        }>(sql`select a.provider,a.knowledge_access as knowledge
         from project_agent m join agent a on m.owner_id=a.owner_id and m.agent_id=a.id
         where m.owner_id=${ownerId} and m.project_id=${projectId} and m.agent_id=${input.agentId} for update of m for share of a`);
        if (!agent) return 'notFound' as const;
        const identity = sql`owner_id=${ownerId} and project_id=${projectId} and agent_id=${input.agentId}`;
        const {
          rows: [existing],
        } = await tx.execute<{ grant_id: string }>(
          sql`select grant_id from project_repository_access where ${identity} for update`,
        );
        if ((existing?.grant_id ?? null) !== input.previous) return 'revisionConflict' as const;
        if (input.action === 'remove') {
          await tx.execute(sql`delete from project_repository_access where ${identity}`);
        } else {
          if (!agent.knowledge || agent.provider !== input.provider) return 'invalid' as const;
          const [pin] = await pins(tx, ownerId, input.repositoryId);
          if (!pin || !input.paths.every((path) => pin.paths.includes(path))) return 'notFound' as const;
          await tx.execute(sql`insert into project_repository_access(owner_id, project_id, agent_id, repository_id, provider, paths)
           values (${ownerId},${projectId},${input.agentId},${pin.id},${input.provider},${JSON.stringify(input.paths)}::jsonb)
           on conflict(owner_id,project_id,agent_id) do update set repository_id=excluded.repository_id,
             provider=excluded.provider,paths=excluded.paths,grant_id=excluded.grant_id,granted_at=excluded.granted_at`);
        }
        return { id: projectId };
      });
    },
  };
}

export async function repositoryReferences(
  db: Database | TaskTransaction,
  scope: ProjectReferenceScope,
): Promise<KnowledgeReference[]> {
  if (
    !scope.agentId ||
    !scope.projectId ||
    !scope.includeKnowledge ||
    !scope.createdAt ||
    scope.parentId ||
    scope.provider === 'deterministic'
  )
    return [];
  const { rows } = await db.execute<{
    id: string;
    title: string;
    source: string;
    excerpt: string;
    policy: ReviewPolicy | null;
  }>(sql`
    select g.grant_id as id, f->>'path' as title, r.name||'@'||r.revision as source,
      left(f->>'text',2000) as excerpt, r.verification_policy as policy
    from project_repository_access g
    join agent a on a.owner_id=g.owner_id and a.id=g.agent_id
    join coding_repository r on r.owner_id=g.owner_id and r.id=g.repository_id
    join github_connection c on c.owner_id=r.owner_id and c.id=r.github_connection_id
    cross join lateral jsonb_array_elements(r.snapshot) f
    where g.owner_id=${scope.ownerId} and g.project_id=${scope.projectId} and g.agent_id=${scope.agentId}
      and g.provider=${scope.provider} and a.provider::text=g.provider and a.knowledge_access
      and g.granted_at<=${scope.createdAt.toISOString()}::timestamptz and ${current}
      and g.paths @> jsonb_build_array(f->>'path') order by title limit 4`);
  return rows
    .filter((row) => allowed(row.title, row.policy))
    .map(({ id, title, source, excerpt }) => ({ id, title, source, excerpt, version: 1, kind: 'document' }));
}
