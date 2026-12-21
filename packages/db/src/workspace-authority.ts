import { isOrganizationPrincipal } from '@overdot/core';
import { sql } from 'drizzle-orm';
import type { Database } from './database';
import type { TaskTransaction } from './task-storage';

export async function workspaceActorAllowed(db:Pick<Database,'execute'>,ownerId:string,actorId?:string|null){
  if(!actorId) return true;
  const {rows:[result]}=await db.execute<{allowed:boolean}>(sql`select workspace_actor_permits(${ownerId},${actorId}) as allowed`);
  return result?.allowed===true;
}

export async function lockWorkspaceManager(tx: TaskTransaction, ownerId: string, actorId: string) {
  if (isOrganizationPrincipal(actorId)) return false;
  if (!isOrganizationPrincipal(ownerId)) return ownerId === actorId;
  const { rows: [org] } = await tx.execute<{ id: string; owner: string }>(sql`
    select o.id, o.owner_id as owner from organization o join workspace w on w.organization_id=o.id
    where w.owner_id=${ownerId} for share of o`);
  if (!org) return false;
  if (org.owner === actorId) return true;
  const { rowCount } = await tx.execute(sql`
    select 1 from organization_member where organization_id=${org.id} and account_id=${actorId} and role='admin' for share`);
  return rowCount === 1;
}
