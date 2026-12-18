import { idSchema, voiceActionSchema } from '@overdot/core';
import { apiError,withMutation } from '@/server/http';
import { relayVoice } from '@/server/realtime';

export function POST(request:Request,{params}:{params:Promise<{conversationId:string;sessionId:string}>}){
  return withMutation(request,voiceActionSchema,async(_,workspaceId,action,scope,loginId)=>{
    const route=await params;
    const conversation=idSchema.safeParse(route.conversationId),session=idSchema.safeParse(route.sessionId);
    if(!conversation.success||!session.success)return apiError('notFound');
    return relayVoice(request,workspaceId,'input',{action,workspaceId,conversationId:conversation.data,sessionId:session.data,actorId:scope.actorId,loginId});
  },'work');
}
