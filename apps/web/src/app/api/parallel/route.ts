import {z} from 'zod';
import {parallelWork} from '@overdot/db/workspace';
import {getDatabase} from '@/server/context';
import {apiError,json,withMutation} from '@/server/http';

export function POST(request:Request){
  return withMutation(request,z.strictObject({after:z.uuid().optional()}),async(_,owner,form,scope)=>
    owner===scope.actorId?json(await parallelWork(getDatabase(),owner,form.after)):apiError('forbidden'));
}
