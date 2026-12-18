import { noticeSettingsSchema } from '@overdot/core';
import { noticeRepository } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError,json,withAccountMutation,withWorkspace } from '@/server/http';

export function GET(request:Request){
  return withWorkspace(request,async(_,scope,access)=>request.headers.get('x-overdot-workspace')!==(access.organizationId??'personal')?apiError('forbidden'):
    json(await noticeRepository(getDatabase(),access.actorId).list(scope)));

}

export function POST(request:Request){
  return withAccountMutation(request,noticeSettingsSchema,async(actor,settings)=>{
    await noticeRepository(getDatabase(),actor).save(settings);
    return json({saved:true});
  });
}
