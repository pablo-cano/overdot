import { sql } from 'drizzle-orm';
import { receipt, usageSummary, type TaskSnapshot, type TaskState, type ModelUsage } from '@overdot/core';
import type { Database } from './database';

type Sample={
  id:string; title:string; state:TaskState; createdAt:string; scheduledFor:string|null; finishedAt:string|null;
  events:TaskSnapshot['events']; meter:{count:number;usage:ModelUsage|null}[];
  reviewAt:string|null; revision:number|null; now:string; ready:string|null;
};

export async function monitor(db:Database,owner:string,personal:boolean,operator:boolean) {
  const pulse=operator && personal ? (await db.execute<{seconds:number}>(sql`select
    extract(epoch from statement_timestamp()-observed_at)::int seconds from service_observation where service='execution'`)).rows[0]?.seconds : undefined;
  const {rows}=await db.execute<Sample>(sql`
    with sample as materialized (
      select t.id,t.title,t.state,t.created_at,t.scheduled_for,t.finished_at,t.coding_budget,t.available_at,w.revision,w.id chain
      from task t left join work_chain w on ${personal} and w.owner_id=t.owner_id and w.current_task=t.id and w.status='waiting'
      where t.owner_id=${owner}
      order by (w.id is not null or t.state='awaiting_approval') desc,
        (t.finished_at is null) desc,case when t.state='queued' then t.available_at end asc nulls last,
        t.created_at desc,t.id limit 30
    )
    select t.id,t.title,t.state,t.created_at::text "createdAt",t.finished_at::text "finishedAt",
      t.scheduled_for::text "scheduledFor",statement_timestamp()::text as now,
      case when t.state='queued' then t.available_at::text end ready,t.revision,
      (select max(recorded_at)::text from workflow_history where owner_id=${owner} and chain_id=t.chain and kind='review') "reviewAt",
      coalesce((select jsonb_agg(jsonb_build_object('id',id,'kind',kind,'attemptNumber',attempt_number,'createdAt',created_at) order by id)
        from task_event where task_id=t.id),'[]') events,
      coalesce(case when t.coding_budget is null then
        (select jsonb_agg(jsonb_build_object('count',model_requests,'usage',usage)) from task_attempt where task_id=t.id)
        else (select jsonb_agg(jsonb_build_object('count',1,'usage',usage)) from coding_model_request where task_id=t.id) end,'[]') meter
    from sample t`);
  const [queue]=(await db.execute<{count:number;age:number|null}>(sql`select count(*)::int as count,extract(epoch from statement_timestamp()-min(available_at))::float8 age from task where owner_id=${owner} and (state in ('queued','retry_wait') or (state='scheduled' and scheduled_for is not null and attempt_count=0))
      and available_at<=statement_timestamp() and (deadline_at is null or deadline_at>statement_timestamp())`)).rows;
  return {pulse,queue,rows:rows.map(row=>{
    const time=receipt(row,row.now);
    const age=(date:string|null)=>date && Date.parse(row.now)>=Date.parse(date)?Date.parse(row.now)-Date.parse(date):null;
    const event=row.events.at(-1);
    return {id:row.id,title:row.title,state:row.state,review:age(row.reviewAt),ready:age(row.ready),time,
      event:row.revision!==null?'w'+row.revision:event?'e'+event.id:undefined,usage:usageSummary(row.meter)};
  })};
}
