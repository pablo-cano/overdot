import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { chmod, lstat, realpath, unlink } from 'node:fs/promises';
import { createConnection } from 'node:net';
import { join } from 'node:path';
import { openAIRealtime, type RealtimeTransport } from '@overdot/agents/realtime';
import { voiceCommandSchema, voiceLimits, voiceOpenSchema, type CatalogModel, type VoiceOpen } from '@overdot/core';
import { allowedOpenAIModels, realtimeConfig } from '@overdot/core/config';
import type { Database } from '@overdot/db';
import { realtimeRepository } from '@overdot/db/queue';
import { generationCredential } from './provider-credentials';
import { startRealtimeSession } from './realtime-session';

const status={busy:409,notFound:404,forbidden:403} as const;
const head={'cache-control':'private, no-store, no-transform','x-content-type-options':'nosniff'};
const equal=(a:VoiceOpen,b:Pick<VoiceOpen,'workspaceId'|'actorId'|'loginId'|'conversationId'>)=>a.workspaceId===b.workspaceId&&a.actorId===b.actorId&&a.loginId===b.loginId&&a.conversationId===b.conversationId;

async function json(request:IncomingMessage):Promise<unknown>{
  if(request.headers['content-type']!=='application/json')return;
  const chunks:Buffer[]=[];let total=0;
  for await (const chunk of request){
    if(!Buffer.isBuffer(chunk)|| (total+=chunk.length)>19000){request.destroy();return;}
    chunks.push(chunk);
  }
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
}

async function removeStale(path:string){
  const previous=await lstat(path).catch((error:NodeJS.ErrnoException)=>{if(error.code!=='ENOENT')throw error;});
  if(!previous)return;
  if(!previous.isSocket()||previous.uid!==process.getuid?.())throw new Error('Review the voice socket directory.');
  const stale=await new Promise<boolean>((resolve)=>{
    const socket=createConnection(path);
    socket.setTimeout(800,()=>{socket.destroy();resolve(false);});
    socket.once('connect',()=>{socket.destroy();resolve(false);});
    socket.once('error',(error:NodeJS.ErrnoException)=>resolve(error.code==='ECONNREFUSED'));
  });
  const current=await lstat(path);
  if(!stale||current.ino!==previous.ino||current.dev!==previous.dev)throw new Error('Realtime already has a live or replaced socket.');
  await unlink(path);
}

export async function voiceBroker(db:Database,options:{directory:string;allows:(input:VoiceOpen)=>boolean;models:(ownerId:string)=>readonly CatalogModel[];transport:RealtimeTransport},signal:AbortSignal){
  const directory=await lstat(options.directory);
  if(!directory.isDirectory()||directory.uid!==process.getuid?.()||(directory.mode&0o077)!==0||await realpath(options.directory)!==options.directory)throw new Error('Voice requires an owner-only IPC volume.');
  const socketPath=join(options.directory,'voice.sock');
  await removeStale(socketPath);
  const repository=realtimeRepository(db);
  const active=new Map<string,{input:VoiceOpen;session:ReturnType<typeof startRealtimeSession>}>();
  const reply=(res:ServerResponse,code:number)=>{if(!res.headersSent)res.writeHead(code,head);res.end();};
  async function handle(request:IncomingMessage,res:ServerResponse){
    if(request.method!=='POST'||!['/start','/input'].includes(request.url??'')){reply(res,404);return;}
    const body=await json(request);
    if(request.url==='/input'){
      const command=voiceCommandSchema.safeParse(body).data;
      if(!command){reply(res,400);return;}
      const live=active.get(command.sessionId);
      if(!live||!equal(live.input,command)){reply(res,404);return;}
      if(!options.allows(live.input)){live.session.close('revoked');reply(res,403);return;}
      reply(res,live.session.act(command.action)?204:409);return;
    }
    const input=voiceOpenSchema.safeParse(body).data;
    if(!input){reply(res,400);return;}
    if(!options.allows(input)){reply(res,403);return;}
    if(active.size>=voiceLimits.global){reply(res,409);return;}
    const models=()=>options.models(input.workspaceId);
    const claim=await repository.open(input,models());
    if(typeof claim==='string'){reply(res,status[claim]);return;}
    if(res.destroyed||signal.aborted){await repository.close(claim);return;}
    res.writeHead(200,{...head,'content-type':'application/x-ndjson; charset=utf-8','x-accel-buffering':'no'});
    res.flushHeaders();
    const session=startRealtimeSession(input,claim.choice.instructions,{
      reserve:()=>repository.reserve(claim,models()),current:()=>repository.current(claim,models()),save:(number,pair)=>repository.save(claim,number,pair,models()),close:()=>repository.close(claim),
    },options.transport,(event)=>{
      if(event.type==='end'){
        active.delete(input.sessionId);
        if(!res.destroyed)res.end(JSON.stringify(event)+'\n');return true;
      }
      if(res.destroyed||res.writableLength>196608)return false;
      res.write(JSON.stringify(event)+'\n');return true;
    });
    if(!res.writableEnded)active.set(input.sessionId,{input,session});
    res.once('close',()=>session.close('interrupted'));
  }
  const server=createServer({requestTimeout:3000,headersTimeout:3000,keepAliveTimeout:2400,maxHeaderSize:4096},(req,res)=>{
    void handle(req,res).catch(()=>reply(res,400));
  });
  server.maxConnections=36;
  await new Promise<void>((resolve,reject)=>{
    server.once('error',reject);server.listen(socketPath,()=>{server.off('error',reject);resolve();});
  });
  await chmod(socketPath,0o600);
  await new Promise<void>((resolve)=>{
    const stop=()=>{
      signal.removeEventListener('abort',stop);
      for(const {session} of active.values())session.close('interrupted');
      server.close(()=>resolve());server.closeAllConnections();
    };
    signal.addEventListener('abort',stop,{once:true});
    if(signal.aborted)stop();
  });
}

export function realtimeWorker(db:Database,signal:AbortSignal){
  const config=realtimeConfig(),key=config&&generationCredential('openai');
  if(!config||!key||!config.models.length||!config.workspaces.length)return;
  return voiceBroker(db,{directory:config.directory,allows:(input)=>config.models.includes(input.model)&&config.workspaces.includes(input.workspaceId),models:allowedOpenAIModels,transport:openAIRealtime(key)},signal);
}
