import { randomUUID } from 'node:crypto';
import { isOrganizationPrincipal, type OrganizationAction, type OrganizationRole, type OrganizationSummary, type WorkspaceAccess } from '@overdot/core';
import { sql } from 'drizzle-orm';
import { agents, workspaces } from './schema';
import type { Database } from './database';
import type { TaskTransaction } from './task-storage';

type Query=Pick<Database,'execute'>;
type OrgRow=OrganizationSummary & { workspaceOwnerId:string; primaryOwnerId:string };
type AuditAction='created'|'renamed'|'invited'|'accepted'|'cancelled'|'roleChanged'|'removed';
type Status='saved'|'forbidden'|'notFound'|'invalid'|'busy';
const organizations=async (db:Query,actorId:string,id?:string) => (await db.execute<OrgRow>(sql`select o.id,o.name,o.logo,w.owner_id as "workspaceOwnerId",o.owner_id as "primaryOwnerId",case when o.owner_id=${actorId} then 'owner' else m.role end as role
  from organization o join workspace w on w.organization_id=o.id left join organization_member m on m.organization_id=o.id and m.account_id=${actorId}
  where (o.owner_id=${actorId} or m.account_id is not null) ${id ? sql`and o.id=${id}` : sql``} order by o.created_at,o.id limit 100`)).rows;

export async function organizationAccess(db:Query,actorId:string,id:string):Promise<WorkspaceAccess|undefined> {
  if (isOrganizationPrincipal(actorId)) return undefined;
  const [scope]=await organizations(db,actorId,id);
  return scope && {actorId,ownerId:scope.workspaceOwnerId,organizationId:scope.id,name:scope.name,role:scope.role};
}

const lock = (tx:TaskTransaction,id:string)=>tx.execute(sql`select id from organization where id=${id} for update`);
const audit = (tx:TaskTransaction,id:string,actor:string,action:AuditAction,target:string|null=null) => tx.execute(sql`insert into organization_audit(organization_id,actor_id,target_id,action) values (${id},${actor},${target},${action})`);
const roleOf = async (tx:TaskTransaction,id:string,target:string) => (await tx.execute<{role:'admin'|'member'}>(sql`select role from organization_member where organization_id=${id} and account_id=${target}`)).rows[0]?.role;

export function organizationRepository(db:Database,actorId:string) {
  if (isOrganizationPrincipal(actorId)) throw new Error('An organization principal cannot manage memberships.');
  return {
    async list() { return (await organizations(db,actorId)).map(({id,name,role,logo})=>({id,name,role,...(logo && {logo})})); },
    async invitations() {
      return (await db.execute<{id:string;name:string;role:'admin'|'member';expiresAt:string}>(sql`select i.id,o.name,i.role,to_char(i.expires_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') as "expiresAt"
        from organization_invite i join organization o on o.id=i.organization_id where i.invitee_id=${actorId} and i.state='pending' and i.expires_at>now() order by i.created_at desc limit 64`)).rows;
    },
    async roster(id:string) {
      return db.transaction(async (tx)=>{
        const [access]=await organizations(tx,actorId,id);
        if (!access || access.role==='member') return undefined;
        const members=(await tx.execute<{id:string;name:string;role:OrganizationRole}>(sql`select u.id,u.name,'owner' as role from "user" u where u.id=${access.primaryOwnerId}
          union all select u.id,u.name,m.role from organization_member m join "user" u on u.id=m.account_id where m.organization_id=${id} order by role desc,name,id`)).rows;
        const invitations=(await tx.execute<{id:string;accountId:string;name:string;role:'admin'|'member'}>(sql`select i.id,i.invitee_id as "accountId",u.name,i.role from organization_invite i join "user" u on u.id=i.invitee_id where i.organization_id=${id} and i.state='pending' and i.expires_at>now() order by i.created_at desc limit 64`)).rows;
        const events=(await tx.execute<{id:string;actor:string|null;action:AuditAction;at:string}>(sql`select a.id::text,u.name as actor,a.action,to_char(a.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') as at from organization_audit a left join "user" u on a.actor_id=u.id where a.organization_id=${id} order by a.id desc limit 32`)).rows;
        return {organization:{id,name:access.name,role:access.role,...(access.logo && {logo:access.logo})},members,invitations,events};
      },{isolationLevel:'repeatable read',accessMode:'read only'});
    },
    async mutate(action:OrganizationAction):Promise<{status:Status;id?:string}> {
      return db.transaction(async (tx)=>{
        if (action.action==='create') {
          const person=await tx.execute(sql`select id from "user" where id=${actorId} for no key update`);
          if (!person.rowCount) return {status:'notFound'};
          const {rows:[count]}=await tx.execute<{total:number}>(sql`select count(*)::int as total from organization where owner_id=${actorId}`);
          if ((count?.total??24)>=24) return {status:'busy'};
          const id=randomUUID(),scope=`org_${id}`;
          await tx.execute(sql`insert into organization(id,name,owner_id,logo) values (${id},${action.name},${actorId},${action.logo ? JSON.stringify(action.logo) : null}::jsonb)`);
          await tx.insert(workspaces).values({ownerId:scope,organizationId:id});
          await tx.insert(agents).values({ownerId:scope});
          await audit(tx,id,actorId,'created');
          return {status:'saved',id};
        }
        if (action.action==='accept') {
          const [identity]=(await tx.execute<{id:string}>(sql`select organization_id as id from organization_invite where id=${action.invitationId} and invitee_id=${actorId}`)).rows;
          if (!identity) return {status:'notFound'};
          const {id}=identity;
          await lock(tx,id);
          const [pending]=(await tx.execute<{role:'admin'|'member'}>(sql`update organization_invite set state='accepted' where id=${action.invitationId} and invitee_id=${actorId} and state='pending' and expires_at>now() returning role`)).rows;
          if (!pending) return {status:'notFound'};
          await tx.execute(sql`insert into organization_member(organization_id,account_id,role) values (${id},${actorId},${pending.role}) on conflict do nothing`);
          await audit(tx,id,actorId,'accepted');
          return {status:'saved',id};
        }
        const id=action.organizationId;
        await lock(tx,id);
        const [actor]=await organizations(tx,actorId,id);
        if (!actor) return {status:'notFound'};
        if (actor.role==='member') return {status:'forbidden'};
        if (action.action==='rename') {
          await tx.execute(sql`update organization set name=${action.name},logo=coalesce(${action.logo ? JSON.stringify(action.logo) : null}::jsonb,logo) where id=${id}`);
          await audit(tx,id,actorId,'renamed');
          return {status:'saved',id};
        }
        if (action.action==='cancel') {
          const [gone]=(await tx.execute<{target:string}>(sql`update organization_invite set state='revoked' where id=${action.invitationId} and organization_id=${id} and state='pending' and (role='member' or ${actor.role}='owner') returning invitee_id as target`)).rows;
          if (!gone) return {status:'notFound'};
          await audit(tx,id,actorId,'cancelled',gone.target);
          return {status:'saved',id};
        }
        const target=action.accountId;
        if (target===actor.primaryOwnerId || target===actorId || isOrganizationPrincipal(target)) return {status:'forbidden'};
        const current=await roleOf(tx,id,target);
        if (actor.role!=='owner' && (current==='admin' || (action.action!=='remove' && action.role==='admin'))) return {status:'forbidden'};
        if (action.action==='invite') {
          const recipient=await tx.execute(sql`select id from "user" where id=${target}`);
          if (!recipient.rowCount) return {status:'notFound'};
          if (current) return {status:'invalid'};
          await tx.execute(sql`update organization_invite set state='revoked' where organization_id=${id} and state='pending' and expires_at<=now()`);
          const {rows:[capacity]}=await tx.execute<{total:number}>(sql`select ((select count(*) from organization_member where organization_id=${id})+(select count(*) from organization_invite where organization_id=${id} and state='pending'))::int as total`);
          if ((capacity?.total??64)>=64) return {status:'busy'};
          const {rowCount}=await tx.execute(sql`insert into organization_invite(organization_id,invitee_id,inviter_id,role) values (${id},${target},${actorId},${action.role}) on conflict do nothing`);
          if (!rowCount) return {status:'busy'};
          await audit(tx,id,actorId,'invited',target);
        } else {
          if (!current) return {status:'notFound'};
          if (action.action==='remove') await tx.execute(sql`delete from organization_member where organization_id=${id} and account_id=${target}`);
          else await tx.execute(sql`update organization_member set role=${action.role} where organization_id=${id} and account_id=${target}`);
          await audit(tx,id,actorId,action.action==='remove'?'removed':'roleChanged',target);
        }
        return {status:'saved',id};
      });
    },
  };
}
