import { orderAction } from '@overdot/core';
import { orderTasks } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

export function POST(request:Request){
  return withMutation(request,orderAction,async(_,owner,form,scope)=>{
    const result=await orderTasks(getDatabase(),owner,scope.actorId,form);
    return result?json(result):apiError('revisionConflict');
  });
}
