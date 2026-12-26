import { sql } from 'drizzle-orm';
import type { Database } from './database';
import { effectSnapshot, effectAction, type EffectAction, type Connector } from '@overdot/core';
import { lockWorkspaceManager } from './workspace-authority';

export async function reviewEffect(db: Database, owner: string, actor: string, request: EffectAction) {
  const action = effectAction.parse(request);
  return db.transaction(async (tx) => {
    if (!(await lockWorkspaceManager(tx, owner, actor))) return false;
    if (action.action === 'stage') {
      const [connection] = (
        await tx.execute<{ discovered: Connector['discovered'] }>(
          sql`select discovered from studio_connector where id=${action.connector} and owner_id=${owner} and state='ready' and revision=${action.revision} and manual is not null for update`,
        )
      ).rows;
      const candidate = connection?.discovered.find((d) => d.name === action.tool && d.writable);
      if (!candidate?.fingerprint) return false;
      const added =
        await tx.execute(sql`insert into mcp_effect(id,owner_id,connector,revision,actor,tool,fingerprint,parameters,state)
   select ${action.id},${owner},${action.connector},${action.revision},${actor},${action.tool},${candidate.fingerprint},${action.parameters},'review'
   where not exists(select 1 from mcp_effect where owner_id=${owner} and connector=${action.connector} and
     (state='running' or (state='uncertain' and reconciled_at is null) or
      (state in ('review','approved') and created_at>now()-interval '10 minutes')))
   on conflict do nothing`);
      if (!added.rowCount) return false;
    } else if (action.action === 'reconcile') {
      const [effect] = (await tx.execute<{ actor: string }>(sql`
        select actor from mcp_effect where id=${action.id} and owner_id=${owner}
        and state='uncertain' and reconciled_at is null for update`)).rows;
      if (!effect || (effect.actor !== actor && await lockWorkspaceManager(tx, owner, effect.actor))) return false;
      const updated = await tx.execute(sql`update mcp_effect set reconciled_at=now(),reconciled_by=${actor},updated_at=now()
        where id=${action.id} and owner_id=${owner} and state='uncertain' and reconciled_at is null`);
      if (!updated.rowCount) return false;
    } else if (action.action === 'approve' || action.action === 'dismiss') {
      const updated =
        await tx.execute(sql`update mcp_effect e set state=${action.action === 'approve' ? 'approved' : 'cancelled'},updated_at=now() from studio_connector s
    where e.id=${action.id} and e.owner_id=${owner} and e.actor=${actor} and e.state='review' and e.created_at>now()-interval '10 minutes'
    and s.id=e.connector and s.owner_id=e.owner_id and s.revision=e.revision and s.state='ready'`);
      if (!updated.rowCount) return false;
    }
    const reviewer = action.action === 'reconcile' ? sql`reconciled_by=${actor}` : sql`actor=${actor}`;
    const unresolved = sql`state='uncertain' and reconciled_at is null`;
    const filter = action.action === 'latest'
      ? sql`connector=${action.connector} and (actor=${actor} or (${unresolved}))`
      : sql`id=${action.id} and ${reviewer}`;
    const [item] = (await tx.execute<{ actor: string }>(sql`
      select id,actor,connector,revision,tool,parameters,state,reading,reconciled_at is not null as reconciled
      from mcp_effect where owner_id=${owner} and ${filter}
      order by (${unresolved}) desc,created_at desc limit 1`)).rows;
    if (action.action === 'latest' && item && item.actor !== actor && await lockWorkspaceManager(tx, owner, item.actor))
      return null;
    return effectSnapshot.parse(item ?? null);
  });
}

export function effectQueue(db: Database) {
  return {
    async claim() {
      return db.transaction(async (tx) => {
        await tx.execute(sql`update mcp_effect set state=case when state='running' then 'uncertain' else 'cancelled' end,updated_at=now()
      where (state in ('approved','review') and created_at<=now()-interval '10 minutes') or (state='running' and updated_at<now()-interval '60 seconds')`);
        const [row] = (
          await tx.execute<{
            id: string;
            owner: string;
            actor: string;
            connector: string;
            revision: number;
            parameters: string;
            tool: string;
            fingerprint: string;
          }>(
            sql`select id,owner_id as owner,actor,connector,revision,parameters,tool,fingerprint from mcp_effect where state='approved' order by updated_at limit 1 for update skip locked`,
          )
        ).rows;
        if (!row) return;
        const [connection] = (
          await tx.execute<Connector & { sealed: string | null }>(
            sql`select id,profile,manual,revision,sealed_credential as sealed from studio_connector where id=${row.connector} and owner_id=${row.owner} and revision=${row.revision} and state='ready' for share`,
          )
        ).rows;
        if (!connection?.manual || !(await lockWorkspaceManager(tx, row.owner, row.actor))) {
          await tx.execute(sql`update mcp_effect set state='cancelled' where id=${row.id}`);
          return;
        }
        await tx.execute(sql`update mcp_effect set state='running',updated_at=now() where id=${row.id}`);
        connection.manual = {
          ...connection.manual,
          tool: row.tool,
          parameters: row.parameters,
          fingerprint: row.fingerprint,
        };
        return { ...row, connection };
      });
    },
    async valid(id: string) {
      return db.transaction(async (tx) => {
        const record = (
          await tx.execute<{
            owner: string;
            actor: string;
          }>(sql`select e.owner_id as owner,e.actor from mcp_effect e join studio_connector s on e.owner_id=s.owner_id and s.id=e.connector and s.revision=e.revision
        where e.id=${id} and e.state='running' and e.created_at>now()-interval '10 minutes' and s.state='ready'`)
        ).rows[0];
        return !!record && (await lockWorkspaceManager(tx, record.owner, record.actor));
      });
    },
    async settle(id: string, reading?: string) {
      await db.execute(
        sql`update mcp_effect set updated_at=now(),state=${reading ? 'done' : 'uncertain'},reading=${reading ?? null} where id=${id} and state='running'`,
      );
    },
  };
}
