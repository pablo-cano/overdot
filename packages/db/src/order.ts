import { sql } from 'drizzle-orm';
import type { OrderAction, OrderPanel } from '@overdot/core';
import type { Database } from './database';
import { lockWorkspaceManager } from './workspace-authority';

type Row=OrderPanel['rows'][number]&{rank:string};
export async function orderTasks(db:Database,owner:string,actor:string,form:OrderAction){
  return db.transaction(async tx=>{
    if(!await lockWorkspaceManager(tx,owner,actor))return;
    if(form.action==='set')await tx.execute(sql`select pg_advisory_xact_lock(331322610,6)`);
    const list=async(lock=false)=>(await tx.execute<Row>(sql`select id,title,priority,state,order_revision revision,coding_repository_id is not null coding,
      coalesce(queue_rank,(extract(epoch from available_at)*1000000)::bigint)::text rank,
      available_at<=statement_timestamp()-interval '15 minutes' aged,
      (available_at<=statement_timestamp() and (state in ('queued','retry_wait') or
        (state='scheduled' and attempt_count=0 and scheduled_for is not null))) ready
      from task where owner_id=${owner} and state in ('queued','retry_wait','scheduled','waiting_dependencies','awaiting_approval')
        and (deadline_at is null or deadline_at>statement_timestamp())
      order by ready desc, aged desc,case when available_at<=statement_timestamp()-interval '15 minutes' then available_at end,
      priority desc,coalesce(queue_rank,(extract(epoch from available_at)*1000000)::bigint),created_at,id
      limit 100 ${lock?sql`for update`:sql.empty()}`)).rows;
    if(form.action==='set'){
      const rows=await list(true);
      const item=rows.find(r=>r.id===form.id);
      if(!item||item.revision!==form.revision)return;
      const save=async(row:Row,priority:number,rank:string|null)=>{
        await tx.execute(sql`update task set priority=${priority},queue_rank=${rank},order_revision=order_revision+1 where owner_id=${owner} and id=${row.id}`);
        await tx.execute(sql`insert into task_order_change(task_id,actor,operation,priority) values(${row.id},${actor},${row===item?form.move:'swap'},${priority})`);
      };
      if(form.move==='up'||form.move==='down'){
        const peers=rows.filter(r=>r.ready&&!r.aged&&r.priority===item.priority&&r.coding===item.coding);
        if(!peers.includes(item))return;
        const other=peers[peers.indexOf(item)+(form.move==='up'?-1:1)];
        if(!other)return;
        if(item.rank===other.rank){
          const base=BigInt(peers[0]!.rank);
          for(const [index,row] of peers.entries())row.rank=String(base+BigInt(index));
          for(const row of peers)if(row!==item&&row!==other)await save(row,row.priority,row.rank);
        }
        await save(other,item.priority,item.rank);
        await save(item,item.priority,other.rank);
      }else await save(item,form.move==='high'?1:form.move==='low'?-1:0,null);
    }
    return {rows:(await list()).map(({rank,...r})=>r)};
  });
}
