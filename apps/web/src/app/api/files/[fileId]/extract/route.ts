import { idSchema,mediaActionSchema } from '@overdot/core';
import { transcriptionEnabled, webConfig } from '@overdot/core/config';
import { mediaRequests } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation, withWorkspace } from '@/server/http';

type Params={params:Promise<{fileId:string}>};

export function POST(request:Request,{params}:Params){
  return withMutation(request,mediaActionSchema,async(_,ownerId,action,scope)=>{
    const id=idSchema.safeParse((await params).fileId);
    if(!id.success) return apiError('invalid');
    if(action.kind==='transcribe'&&!transcriptionEnabled()) return apiError('forbidden');
    const state=await mediaRequests(getDatabase(),ownerId,scope.actorId).request(id.data,action);
    return state==='saved'?json({id:id.data},202):apiError(state==='conflict'?'busy':state);
  });
}

export function DELETE(request:Request,{params}:Params){
  if(request.headers.get('origin')!==webConfig().origin) return apiError('forbidden');
  return withWorkspace(request,async(_,ownerId,scope)=>{
    const id=idSchema.safeParse((await params).fileId);
    if(!id.success||!await mediaRequests(getDatabase(),ownerId,scope.actorId).cancel(id.data)) return apiError('notFound');
    return json({id:id.data});
  });
}
