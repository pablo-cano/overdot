import { sql } from 'drizzle-orm';
import { progressSignal,receipt, usageSummary, type TaskSnapshot, type TaskState, type ModelUsage } from '@overdot/core';
import type { Database } from './database';

type Sample={
  id:string; title:string; state:TaskState; createdAt:string; scheduledFor:string|null; finishedAt:string|null;
  route:null|{original:string;candidate:string;model:string;mode:string;matched:number};
  admission:null|{reason:string|null;rules:{scope:string;revision:number}[]};
  events:TaskSnapshot['events']; meter:{count:number;usage:ModelUsage|null}[];
  reviewAt:string|null; revision:number|null; now:string; ready:string|null;
};

export async function monitor(db:Database,owner:string,personal:boolean,operator:boolean) {
  const {rows}=await db.execute<Sample>(sql`
    with sample as materialized (
      select t.id,t.title,t.state,t.model_route,t.admission,t.created_at,t.scheduled_for,t.finished_at,t.coding_budget,t.available_at,w.revision,w.id chain
      from task t left join work_chain w on ${personal} and w.owner_id=t.owner_id and w.current_task=t.id and w.status='waiting'
      where t.owner_id=${owner}
      order by (w.id is not null or t.state='awaiting_approval') desc,
        (t.finished_at is null) desc,case when t.state='queued' then t.available_at end asc nulls last,
        t.created_at desc,t.id limit 30
    )
    select t.id,t.title,t.state,t.model_route route,t.admission,t.created_at::text "createdAt",t.finished_at::text "finishedAt",
      t.scheduled_for::text "scheduledFor",statement_timestamp()::text as now,
      case when t.state='queued' then t.available_at::text end ready,t.revision,
      (select max(recorded_at)::text from workflow_history where owner_id=${owner} and chain_id=t.chain and kind='review') "reviewAt",
      coalesce((select jsonb_agg(jsonb_build_object('id',id,'kind',kind,'failure',failure,'attemptNumber',attempt_number,'createdAt',created_at) order by id)
        from task_event where task_id=t.id),'[]') events,
      coalesce(case when t.coding_budget is null then
        (select jsonb_agg(jsonb_build_object('count',model_requests,'usage',usage)) from task_attempt where task_id=t.id)
        else (select jsonb_agg(jsonb_build_object('count',1,'usage',usage)) from coding_model_request where task_id=t.id) end,'[]') meter
    from sample t`);
  const [summary]=(await db.execute<{count:number;age:number|null;active:number;pulse:number|null}>(sql`
    select count(*) filter(where ready)::int as count,
      extract(epoch from statement_timestamp()-(min(available_at) filter(where ready)))::float8 age,
      count(*) filter(where state in ('running','cancel_requested') and lease_until>statement_timestamp())::int active,
      ${operator && personal ? sql`(select extract(epoch from statement_timestamp()-observed_at)::int
        from service_observation where service='execution')` : sql`null`} pulse
    from (
      select state,lease_until,available_at,
        (state in ('queued','retry_wait') or (state='scheduled' and scheduled_for is not null and attempt_count=0))
        and available_at<=statement_timestamp() and (deadline_at is null or deadline_at>statement_timestamp()) ready
      from task where owner_id=${owner} and state in ('queued','retry_wait','scheduled','running','cancel_requested')
    ) candidates`)).rows;
  const {active,pulse,...queue}=summary!;
  const {rows:week}=await db.execute<{day:string;done:number;failed:number;median:number|null;p95:number|null;p99:number|null;peak:number}>(sql`
    with dates as (
      select (statement_timestamp() at time zone 'UTC')::date-n d from generate_series(0,6) n
    ), bounds as (
      select d,d::timestamp at time zone 'UTC' lo,(d+1)::timestamp at time zone 'UTC' hi from dates
    ), finishes as (
      select (finished_at at time zone 'UTC')::date d,
        count(*) filter(where state='completed')::int done,count(*) filter(where state='failed')::int failed,
        percentile_cont(array[0.5,0.95,0.99]) within group (order by extract(epoch from finished_at-created_at)) filter(where state='completed') as latency
      from task where owner_id=${owner} and finished_at>=(select min(lo) from bounds) group by 1
    ), spans as (
      select a.started_at start_at,coalesce(a.finished_at,least(t.lease_until,statement_timestamp())) stop_at
      from task_attempt a join task t on t.id=a.task_id where t.owner_id=${owner}
        and (a.finished_at is null or a.finished_at>=(select min(lo) from bounds))
    ), edges as (
      select e.instant,e.delta from spans s
      cross join lateral (values(s.start_at,1),(s.stop_at,-1)) e(instant,delta)
      where s.stop_at>s.start_at
      union all select lo,0 from bounds
    ), peaks as (
      select instant,sum(delta) over(order by instant range unbounded preceding) slots from edges
    ), daily as (
      select (instant at time zone 'UTC')::date d,max(slots)::int peak from peaks group by 1
    )
    select d::text as "day",coalesce(done,0) done,coalesce(failed,0) failed,latency[1] median,latency[2] p95,latency[3] p99,
      coalesce(daily.peak,0) peak
    from bounds b left join finishes using(d) left join daily using(d) order by d`);
  const system=operator&&personal? (await db.execute<{size:number;slots:number}>(sql`
    select pg_database_size(current_database())::float8 as size,
      greatest(0,current_setting('max_connections')::int-count(*))::int slots
      from pg_stat_activity where backend_type='client backend'`)).rows[0]:undefined;
  const workers=system?(await db.execute<{cpu:number;rss:number;heap:number;lag:number|null;age:number;active:number;capacity:number}>(sql`
    select cpu,rss::float8,heap::float8,lag,active,capacity,extract(epoch from statement_timestamp()-observed_at)::float8 age
    from worker_sample where observed_at>statement_timestamp()-interval '45 seconds' order by instance limit 32`)).rows:[];
  const cpu=process.cpuUsage();
  const telemetry=system?{...system,workers,heap:process.memoryUsage().heapUsed,rss:process.memoryUsage().rss,cpu:(cpu.user+cpu.system)/1e6}:undefined;
  return {telemetry,pulse:pulse ?? undefined,week:week.map(day=>({...day,active})),queue,rows:rows.map(row=>{
    const time=receipt(row,row.now);
    const age=(date:string|null)=>date && Date.parse(row.now)>=Date.parse(date)?Date.parse(row.now)-Date.parse(date):null;
    const event=row.events.at(-1);
    return {route:row.route,signal:progressSignal(row,Date.parse(row.now)),admission:row.admission,id:row.id,title:row.title,state:row.state,review:age(row.reviewAt),ready:age(row.ready),time,
      event:row.revision!==null?'w'+row.revision:event?'e'+event.id:undefined,usage:usageSummary(row.meter)};
  })};
}
