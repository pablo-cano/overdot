import { conversationSearchSchema } from '@overdot/core';
import { json,withMutation } from '@/server/http';

export function POST(request:Request){
  return withMutation(request,conversationSearchSchema,async(repository,_,{query})=>{
    const items=await repository.searchConversations(query);
    return json(items.map(({id,title})=>({id,title})));
  },'work');
}
