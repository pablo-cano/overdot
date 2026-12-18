import { artifactLimits, mediaLimits, type MediaAction, type MediaStatus, type StillImageFormat } from '@overdot/core';
import { sql } from 'drizzle-orm';
import type { Database } from './database';
import { admitService } from './service-policy';

type Job = { id:string; ownerId:string; attempt:number; format:'pdf'|'wav'|StillImageFormat; kind:MediaAction['kind']; language:MediaAction['language'] };
type Row = Job & { allowed:boolean };
type Outcome = {failure:NonNullable<MediaStatus['failure']>} | {pages:{number:number;text:string}[]};

export function mediaRequests(db:Database,ownerId:string,actorId:string){
  return {
    async request(id:string,action:MediaAction) {
      return db.transaction(async(tx)=>{
        const {rows:[owner]}=await tx.execute<{ok:boolean}>(sql`select workspace_actor_permits(owner_id,${actorId}) as ok from workspace where owner_id=${ownerId} for no key update`);
        if(!owner?.ok) return 'forbidden';
        const {rows:[file]}=await tx.execute<{format:string; image_pages:number|null}>(sql`select a.format,p.image_pages from artifact a left join artifact_pdf p on p.artifact_id=a.id where a.id=${id} and a.owner_id=${ownerId} and a.state='ready' and a.origin='upload' for share of a`);
        if(!file) return 'notFound';
        if(action.kind==='transcribe'?file.format!=='wav':!['png','jpeg','pdf'].includes(file.format)||file.format==='pdf'&&(!file.image_pages||file.image_pages>mediaLimits.ocrPages)) return 'invalid';
        const {rows:[existing]}=await tx.execute<{kind:string;language:string;state:string}>(sql`select kind,language,state from artifact_extraction where artifact_id=${id}`);
        if(existing&&(existing.kind!==action.kind||existing.language!==action.language))return 'conflict';
        if(existing&&!action.retry)return 'saved';
        if(action.retry&&(!existing||action.kind!=='ocr'))return 'conflict';
        if(action.retry&&['queued','running'].includes(existing!.state))return 'saved';
        const {rows:[total]}=await tx.execute<{count:number}>(sql`select count(*)::int as count from artifact_extraction e join artifact a on a.id=e.artifact_id where a.owner_id=${ownerId} and e.state in ('queued','running')`);
        if(!total || total.count>=8) return 'busy';
        if(action.retry){
          const {rowCount}=await tx.execute(sql`update artifact_extraction set initiator_id=${actorId},state='queued',failure=null,requested_at=clock_timestamp() where artifact_id=${id} and kind='ocr' and state='failed' and attempt<2 and failure in ('unavailable','interrupted')`);
          return rowCount===1?'saved':'conflict';
        }
        await tx.execute(sql`insert into artifact_extraction(artifact_id,initiator_id,kind,language) values(${id},${actorId},${action.kind},${action.language})`);
        return 'saved';
      });
    },
    async cancel(id:string) {
      const {rowCount}=await db.execute(sql`update artifact_extraction e set state='cancelled',lease_until=null from artifact a where a.id=e.artifact_id and a.id=${id} and a.owner_id=${ownerId} and a.state='ready' and workspace_actor_permits(a.owner_id,${actorId}) and e.state in ('queued','running')`);
      return rowCount===1;
    },
  };
}

export function mediaQueue(db:Database){
  return {
    claim:()=>db.transaction(async(tx)=>{
      const {rows:[lock]}=await tx.execute<{ok:boolean}>(sql`select pg_try_advisory_xact_lock(331322610,20) as ok`);
      if(!lock?.ok) return;
      await tx.execute(sql`update artifact_extraction set state=case when kind='ocr' and attempt<2 then 'queued' else 'failed' end,
        failure=case when kind='ocr' and attempt<2 then null else 'interrupted' end,lease_until=null where state='running' and lease_until<=clock_timestamp()`);
      await tx.execute(sql`update artifact_extraction e set state='failed',failure='scopeRevoked' from artifact a where a.id=e.artifact_id and e.state='queued' and (not workspace_actor_permits(a.owner_id,e.initiator_id) or a.state<>'ready')`);
      const {rows:[job]}=await tx.execute<Job>(sql`with next as (select e.artifact_id from artifact_extraction e where e.state='queued'
          and not exists(select 1 from artifact_extraction where state='running') order by e.requested_at,e.artifact_id limit 1 for update of e skip locked)
        update artifact_extraction e set state='running',attempt=e.attempt+1,lease_until=clock_timestamp()+interval '45 seconds'
        from next,artifact a where a.id=next.artifact_id and e.artifact_id=next.artifact_id returning e.artifact_id as id,a.owner_id as "ownerId",a.format,e.attempt,e.kind,e.language`);
      return job;
    }),
    async active(job:Job){
      const {rowCount}=await db.execute(sql`select 1 from artifact_extraction e join artifact a on a.id=e.artifact_id where a.id=${job.id} and a.state='ready' and e.state='running' and e.attempt=${job.attempt} and e.lease_until>clock_timestamp() and workspace_actor_permits(a.owner_id,e.initiator_id)`);
      return rowCount===1;
    },
    async ocrPages(job:Job){
      const {rows}=await db.execute<{number:number}>(sql`select number from artifact_pdf_page where artifact_id=${job.id} and image_only order by number limit ${mediaLimits.ocrPages+1}`);
      return rows.map(({number})=>number);
    },
    async dispatchTranscription(job:Job){
      return db.transaction(async(tx)=>{
        const {rows:[row]}=await tx.execute<Row>(sql`select a.id,a.owner_id as "ownerId",a.format,e.attempt,e.kind,e.language,workspace_actor_permits(a.owner_id,e.initiator_id) as allowed
          from artifact_extraction e join artifact a on a.id=e.artifact_id where a.id=${job.id} and a.state='ready' and e.state='running' and e.kind='transcribe' and e.dispatched_at is null and e.attempt=${job.attempt} and e.lease_until>clock_timestamp() for update of e`);
        if(!row?.allowed || row.ownerId!==job.ownerId || !await admitService(tx,job.ownerId,'model_request',`media:${job.id}:transcription`)) return false;
        await tx.execute(sql`update artifact_extraction set dispatched_at=clock_timestamp() where artifact_id=${job.id}`);
        return true;
      });
    },
    async settle(job:Job,outcome:Outcome){
      return db.transaction(async(tx)=>{
        const {rows:[row]}=await tx.execute<{allowed:boolean}>(sql`select a.state='ready' and workspace_actor_permits(a.owner_id,e.initiator_id) as allowed from artifact_extraction e join artifact a on a.id=e.artifact_id where a.id=${job.id} and e.state='running' and e.attempt=${job.attempt} and e.lease_until>clock_timestamp() for update of e`);
        if(!row) return false;
        const failure:MediaStatus['failure']=!row.allowed?'scopeRevoked':'failure' in outcome?outcome.failure:null;
        let hasText=false;
        if(!failure&&'pages' in outcome){
          for(const page of outcome.pages){
            if(!page.text) continue;
            if(job.format==='pdf'){
              const {rowCount}=await tx.execute(sql`update artifact_pdf_page set text=${page.text},image_only=false,ocr_language=${job.language} where artifact_id=${job.id} and number=${page.number} and image_only`);
              hasText ||= rowCount===1;
            } else hasText=true;
          }
          const first=outcome.pages.find(({text})=>!!text)?.text.slice(0,artifactLimits.preview);
          if(hasText&&first){
            if(job.format==='pdf') await tx.execute(sql`update artifact_pdf set status='text' where artifact_id=${job.id}`);
            await tx.execute(sql`insert into artifact_extract(artifact_id,excerpt) values(${job.id},${first}) on conflict do nothing`);
          }
        }
        if(job.kind==='transcribe'&&!failure){
          const {rowCount}=await tx.execute(sql`select 1 from artifact_extraction where artifact_id=${job.id} and dispatched_at is not null`);
          if(!rowCount) throw new Error('Transcription result requires a dispatch receipt.');
        }
        await tx.execute(sql`update artifact_extraction set state=${failure?'failed':hasText?'completed':'noText'},failure=${failure},lease_until=null where artifact_id=${job.id}`);
        return true;
      });
    },
  };
}

export type MediaQueue=ReturnType<typeof mediaQueue>;
export type MediaJob=Job;
