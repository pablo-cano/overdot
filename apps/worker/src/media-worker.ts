import { setTimeout as delay } from 'node:timers/promises';
import { artifactLimits, mediaLimits, wavSamples, type ArtifactStore, type Locale } from '@overdot/core';
import { transcriptionEnabled } from '@overdot/core/config';
import type { Database } from '@overdot/db';
import { artifactRepository, mediaQueue, publishDictation, processDictation, type MediaJob } from '@overdot/db/queue';
import { cleanExtract, recognizePages } from '@overdot/documents';
import { generationCredential } from './provider-credentials';

export type Transcribe=(bytes:Uint8Array,language:Locale,signal:AbortSignal)=>Promise<string>;

export function openAITranscription(key:string,transport:typeof fetch=fetch):Transcribe {
  return async(bytes,language,signal)=>{
    if(!wavSamples(bytes)) throw new Error('Review audio format.');
    const body=new FormData();
    body.set('file',new Blob([Uint8Array.from(bytes)],{type:'audio/wav'}),'recording.wav');
    body.set('model','gpt-4o-mini-transcribe');
    body.set('language',language);
    body.set('response_format','json');
    const response=await transport('https://api.openai.com/v1/audio/transcriptions',{method:'POST',headers:{authorization:`Bearer ${key}`},body,redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(25_000)])});
    if(!response.ok||!response.body) throw new Error('Transcription unavailable.');
    const reader=response.body.getReader(), chunks:Uint8Array[]=[];
    let total=0;
    try {
      for(;;){
        const {value,done}=await reader.read();if(done)break;
        total+=value.byteLength;
        if(total>32_000) throw new Error('Transcription output exceeds its budget.');
        chunks.push(value);
      }
    } finally { await reader.cancel().catch(()=>undefined); }
    const data:unknown=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
    if(!data||typeof data!=='object'||!('text' in data)||typeof data.text!=='string') throw new Error('Unknown transcription format.');
    return cleanExtract(data.text,artifactLimits.preview);
  };
}

export const configuredTranscription=()=>{
  const key=transcriptionEnabled()?generationCredential('openai'):undefined;
  const owners=new Set((process.env.OVERDOT_TRANSCRIPTION_WORKSPACES??'').split(',').map((id)=>id.trim()).filter(Boolean));
  return key&&owners.size?{owners:[...owners],run:openAITranscription(key),permits:(ownerId:string)=>owners.has(ownerId)}:undefined;
};

type TranscriptionService={owners?:string[];run:Transcribe;permits:(ownerId:string)=>boolean};

export async function executeMedia(db:Database,store:ArtifactStore,job:MediaJob,shutdown:AbortSignal,transcription?:TranscriptionService){
  const queue=mediaQueue(db), done=new AbortController(), interrupted=new AbortController();
  const signal=AbortSignal.any([shutdown,interrupted.signal,AbortSignal.timeout(35_000)]);
  const watch=(async()=>{
    while(!done.signal.aborted){
      await delay(350,undefined,{signal:done.signal}).catch(()=>undefined);
      if(!done.signal.aborted&&!await queue.active(job).catch(()=>false)){interrupted.abort();break;}
    }
  })();
  try {
    const file=await artifactRepository(db,job.ownerId,store).read(job.id);
    if(!file || file.metadata.format!==job.format) {await queue.settle(job,{failure:'rejected'});return;}
    if(job.kind==='transcribe'){
      if(!transcription){await queue.settle(job,{failure:'unavailable'});return;}
      if(!transcription.permits(job.ownerId)){await queue.settle(job,{failure:'executionBudget'});return;}
      if(job.format!=='wav'||!wavSamples(file.bytes)){await queue.settle(job,{failure:'rejected'});return;}
      signal.throwIfAborted();
      if(!await queue.dispatchTranscription(job)){await queue.settle(job,{failure:'executionBudget'});return;}
      signal.throwIfAborted();
      const text=cleanExtract(await transcription.run(file.bytes,job.language,signal),artifactLimits.preview);
      signal.throwIfAborted();await queue.settle(job,{pages:[{number:1,text}]});
    } else {
      if(job.format==='wav'){await queue.settle(job,{failure:'rejected'});return;}
      const pages=job.format==='pdf'?await queue.ocrPages(job):[1];
      if(!pages.length||pages.length>mediaLimits.ocrPages){await queue.settle(job,{failure:'rejected'});return;}
      const read=await recognizePages(file.bytes,job.format,pages,job.language,signal);
      signal.throwIfAborted();await queue.settle(job,{pages:read});
    }
  } catch {await queue.settle(job,{failure:signal.aborted?'interrupted':'unavailable'});}
  finally {done.abort();await watch;}
}

async function runDictation(db:Database,signal:AbortSignal,transcription?:TranscriptionService){
  let published=0;
  while(!signal.aborted){
    try {
      if(Date.now()-published>15000){
        await publishDictation(db,transcription?.owners??[]);
        published=Date.now();
      }
      if(transcription)await processDictation(db,transcription,signal);
    } catch {console.warn(JSON.stringify({event:'dictation_queue_unavailable'}));}
    await delay(transcription?500:15000,undefined,{signal}).catch(()=>undefined);
  }
}

export async function runMedia(db:Database,store:ArtifactStore,signal:AbortSignal,transcription?:TranscriptionService){
  const queue=mediaQueue(db);
  const dictation=runDictation(db,signal,transcription);
  while(!signal.aborted){
    try {
      const job=await queue.claim();if(job) await executeMedia(db,store,job,signal,transcription);}
    catch {console.warn(JSON.stringify({event:'media_queue_unavailable'}));}
    await delay(350,undefined,{signal}).catch(()=>undefined);
  }
  await dictation;
}
