import { defaultNoticeSettings,noticesSchema,noticeSettingsSchema,readinessObservation,type NoticeSettings,type ReadinessObservation } from '@overdot/core';
import { sql } from 'drizzle-orm';
import type { Database } from './database';

export function noticeRepository(db:Database,actorId:string){
  return {
    async settings(){
      const {rows:[settings]}=await db.execute<NoticeSettings>(sql`select completed,failed,approval,coding,automation from notice_settings where actor_id=${actorId}`);
      return settings?noticeSettingsSchema.parse(settings):defaultNoticeSettings;
    },
    async save(input:NoticeSettings){
      await db.execute(sql`insert into notice_settings(actor_id,completed,failed,approval,coding,automation) values(${actorId},${input.completed},${input.failed},${input.approval},${input.coding},${input.automation})
        on conflict(actor_id) do update set completed=excluded.completed,failed=excluded.failed,approval=excluded.approval,coding=excluded.coding,automation=excluded.automation`);
    },
    async list(ownerId:string){
      const {rows}=await db.execute<{id:string;kind:string;taskId:string|null;createdAt:Date|string}>(sql`
        with recent as (
          select 't:'||e.id as id,e.created_at as "createdAt",x.id as "taskId",case
            when e.kind='approval_requested' then 'approval'
            when x.coding_repository_id is not null and e.kind='completed' then 'coding'
            when o.id is not null then 'automation'
            when e.kind='completed' then 'completed' else 'failed' end as kind
          from task x join task_event e on e.task_id=x.id left join automation_occurrence o on o.task_id=x.id and o.owner_id=x.owner_id
          where x.owner_id=${ownerId} and e.kind in ('completed','failed','execution_expired','approval_requested') and e.created_at>statement_timestamp()-interval '30 days'
            and (e.kind<>'approval_requested' or (x.state='awaiting_approval' and exists(select 1 from tool_work a where a.task_id=x.id and a.owner_id=x.owner_id and a.expires_at>statement_timestamp() and a.state='pending')))
          union all
          select 'p:'||p.id,p.created_at,null::uuid,'approval' from github_publication p where p.owner_id=${ownerId} and p.state='pending' and p.expires_at>statement_timestamp() and p.created_at>statement_timestamp()-interval '30 days'
        )
        select r.* from recent r left join notice_settings p on p.actor_id=${actorId}
        where workspace_actor_permits(${ownerId},${actorId}) and coalesce(case r.kind when 'completed' then p.completed when 'failed' then p.failed when 'approval' then p.approval when 'coding' then p.coding when 'automation' then p.automation else false end,true)
        order by "createdAt" desc,id desc limit 40`);
      return noticesSchema.parse(rows.map((row)=>({...row,createdAt:new Date(row.createdAt).toISOString()})));
    },
  };
}

export async function publishServiceObservations(db:Database,values:ReadinessObservation[]){
  const checked=values.map((row)=>readinessObservation.parse(row));
  await db.execute(sql`insert into service_observation(service,state,credential,detail)
    select service,state,credential,detail from jsonb_to_recordset(${JSON.stringify(checked)}::jsonb) record(service text,state text,credential text,detail text)
    on conflict(service) do update set state=excluded.state,credential=excluded.credential,detail=excluded.detail,observed_at=statement_timestamp()`);
}

export async function currentServiceObservations(db:Database){
  const {rows}=await db.execute<ReadinessObservation & {observedAt:Date|string}>(sql`select service,state,credential,detail,observed_at as "observedAt" from service_observation where observed_at>statement_timestamp()-interval '45 seconds'`);
  return rows.map(({observedAt,...record})=>({...readinessObservation.parse(record),observedAt:new Date(observedAt)}));
}

export async function sampleWorker(db:Database,s:{instance:string;cpu:number;rss:number;heap:number;active:number;capacity:number;lag:number|null}){
  await db.execute(sql`with expired as (
    delete from worker_sample where observed_at<statement_timestamp()-interval '5 minutes' and instance<>${s.instance}
  )
  insert into worker_sample(instance,cpu,rss,heap,lag,active,capacity)
  values(${s.instance},${s.cpu},${s.rss},${s.heap},${s.lag},${s.active},${s.capacity})
  on conflict(instance) do update set observed_at=statement_timestamp(),cpu=excluded.cpu,rss=excluded.rss,
    heap=excluded.heap,lag=excluded.lag,active=excluded.active,capacity=excluded.capacity`);
}
