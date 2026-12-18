import { mayManage } from '@overdot/core';
import { deploymentPolicy } from '@overdot/core/config';
import { workspaceUsage } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, json, withWorkspace } from '@/server/http';

export function GET(request:Request){
  return withWorkspace(request,async(_,scopeId,scope)=>{
    if(!deploymentPolicy().commercial) return apiError('notFound');
    if(!mayManage(scope)) return apiError('forbidden');
    const raw=new URL(request.url).searchParams.get('days')??'30';
    if(!/^(?:7|30|90)$/u.test(raw)) return apiError('invalid');
    return json(await workspaceUsage(getDatabase(),scopeId,Number(raw)));
  });
}
