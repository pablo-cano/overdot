import { idSchema, voiceStartSchema } from '@overdot/core';
import { realtimeConfig } from '@overdot/core/config';
import { apiError,withMutation } from '@/server/http';
import { relayVoice } from '@/server/realtime';

export function POST(request:Request,{params}:{params:Promise<{conversationId:string}>}){
  return withMutation(request,voiceStartSchema,async(_,workspaceId,input,scope,loginId)=>{
    const id=idSchema.safeParse((await params).conversationId);
    if(!id.success)return apiError('notFound');
    if(!realtimeConfig()?.models.includes(input.model))return apiError('providerUnavailable');
    return relayVoice(request,workspaceId,'start',{...input,workspaceId,conversationId:id.data,actorId:scope.actorId,loginId});
  },'work');
}
