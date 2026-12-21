import { sql } from 'drizzle-orm';
import type { BudgetRow,RequestBudget } from '@overdot/core';
import type { Database } from './database';
import type { TaskTransaction } from './task-storage';
import { lockWorkspaceManager } from './workspace-authority';
import { admitService } from './service-policy';

const fields=sql`id,name,budget_revision revision,reserved_requests used,request_limit as "limit"`;
export async function budgets(db:Database,owner:string,actor:string,change?:RequestBudget){
  return db.transaction(async tx=>{
    if(!await lockWorkspaceManager(tx,owner,actor))return;
    if(change){
      const table=change.scope==='agent'?sql`agent`:sql`project`;
      return (await tx.execute<BudgetRow>(sql`update ${table} set request_limit=${change.limit},
        reserved_requests=case when ${change.reset||change.limit===null} then 0 else reserved_requests end,
        budget_revision=budget_revision+1 where owner_id=${owner} and id=${change.id}
          and budget_revision=${change.revision} and reserved_requests=${change.used}
        returning ${fields},${change.scope}::text as scope`)).rows;
    }
    return (await tx.execute<BudgetRow>(sql`select ${fields},'agent' as scope from agent where owner_id=${owner}
      union all select ${fields},'project' as scope from project where owner_id=${owner} order by scope,name,id`)).rows;
  });
}

export async function reserveRequest(tx:TaskTransaction,work:{ownerId:string;agentId:string;projectId:string|null},identity?:string){
  const limited=[];
  for(const [table,id] of [[sql`agent`,work.agentId],[sql`project`,work.projectId]] as const){
    if(!id)continue;
    const target=sql`${table} where owner_id=${work.ownerId} and id=${id}`;
    const [row]=(await tx.execute<{cap:number|null;used:number}>(sql`select request_limit cap,reserved_requests used from ${target} for no key update`)).rows;
    if(!row)return false;
    if(row.cap!==null){
      if(row.used>=row.cap)return false;
      limited.push(sql`update ${table} set reserved_requests=reserved_requests+1 where owner_id=${work.ownerId} and id=${id}`);
    }
  }
  if(identity&&!await admitService(tx,work.ownerId,'model_request',identity))return false;
  for(const statement of limited)await tx.execute(statement);
  return true;
}
