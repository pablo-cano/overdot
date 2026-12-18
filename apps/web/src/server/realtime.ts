import { request as httpRequest } from 'node:http';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { realtimeConfig } from '@overdot/core/config';
import { apiError } from './http';

const failures={400:'invalid',403:'forbidden',404:'notFound',409:'busy'} as const;
export async function relayVoice(request:Request,workspaceId:string,route:'start'|'input',payload:unknown){
  const settings=realtimeConfig();
  if(!settings?.models.length||!settings.workspaces.includes(workspaceId))return apiError('providerUnavailable');
  return await new Promise<Response>((resolve)=>{
    const body=JSON.stringify(payload);
    const upstream=httpRequest({socketPath:join(settings.directory,'voice.sock'),path:`/${route}`,method:'POST',signal:request.signal,
      headers:{'content-type':'application/json','content-length':Buffer.byteLength(body)},timeout:8000},(incoming)=>{
      upstream.setTimeout(0);
      const status=incoming.statusCode??500;
      if(status===200&&route==='start'&&incoming.headers['content-type']==='application/x-ndjson; charset=utf-8'){
        const stream=Readable.toWeb(incoming) as ReadableStream<Uint8Array>;
        resolve(new Response(stream,{headers:{'content-type':'application/x-ndjson; charset=utf-8','cache-control':'private, no-store, no-transform','x-accel-buffering':'no','x-content-type-options':'nosniff'}}));return;
      }
      incoming.resume();
      if(status===204&&route==='input'){resolve(new Response(null,{status:204,headers:{'cache-control':'private, no-store'}}));return;}
      resolve(apiError(failures[status as keyof typeof failures]??'providerUnavailable'));
    });
    upstream.once('error',()=>resolve(apiError('providerUnavailable')));
    upstream.once('timeout',()=>upstream.destroy());
    upstream.end(body);
  });
}
