import { sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { Database } from './database';
import { workspaceActorAllowed } from './workspace-authority';

type Scope = { ownerId: string; initiatorId?: string | null; agentId: string; projectId: string | null; id: string };
export function profileQueue(db: Database) {
  return {
    async lease(scope: Scope, origin: string) {
      const { ownerId, agentId, projectId, id } = scope;
      const actor = scope.initiatorId ?? ownerId;
      const lease = randomUUID();
      const [row] = (
        await db.execute<{
          sealed: string | null;
        }>(sql`insert into navigation_profile(owner_id,actor,agent_id,project,origin,lease_id,lease_until)
    select ${ownerId},${actor},${agentId},${projectId ?? ''},${origin},${lease},now()+interval '60 seconds'
    where exists(select 1 from task where id=${id} and owner_id=${ownerId} and state='running' and navigation='remember' and coalesce(initiator_id,owner_id)=${actor} and agent_id=${agentId} and coalesce(project_id::text,'')=${projectId ?? ''})
    on conflict(owner_id,actor,agent_id,project,origin) do update set lease_id=excluded.lease_id,lease_until=excluded.lease_until
    where navigation_profile.lease_until is null or navigation_profile.lease_until<now()
    returning case when expires_at>now() then sealed end as sealed`)
      ).rows;
      if (!row) return;
      return { sealed: row.sealed, lease };
    },
    async commit(scope: Scope, lease: string, sealed: string) {
      return db.transaction(async (tx) => {
        if (!(await workspaceActorAllowed(tx, scope.ownerId, scope.initiatorId))) return false;
        const updated =
          await tx.execute(sql`update navigation_profile set sealed=${sealed},lease_id=null,lease_until=null,expires_at=now()+interval '8 hours'
        where owner_id=${scope.ownerId} and lease_id=${lease} and lease_until>now() and exists(select 1 from task where id=${scope.id} and state='running' and lease_until>now())`);
        return !!updated.rowCount;
      });
    },
    async release(lease: string) {
      await db.execute(sql`update navigation_profile set lease_id=null,lease_until=null where lease_id=${lease}`);
    },
    async purge() {
      await db.execute(sql`delete from mcp_login where expires_at<=now()`);
      await db.execute(
        sql`delete from navigation_profile where expires_at<=now() and (lease_until is null or lease_until<=now())`,
      );
    },
  };
}

export async function forgetProfiles(db: Database, owner: string, actor: string) {
  await db.transaction(async tx=>{
    await tx.execute(sql`delete from live_browser where owner_id=${owner} and actor=${actor}`);
    await tx.execute(sql`delete from navigation_profile where owner_id=${owner} and actor=${actor}`);
  });
}
