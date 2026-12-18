import { organizationActionSchema, idSchema } from '@overdot/core';
import { deploymentPolicy } from '@overdot/core/config';
import { organizationRepository } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, json, withAccount, withAccountMutation } from '@/server/http';

export function GET(request:Request) {
  return withAccount(request,async(actorId)=>{
    if (!deploymentPolicy().organizations) return apiError('notFound');
    const repository=organizationRepository(getDatabase(),actorId);
    const target=new URL(request.url).searchParams.get('id');
    if(target!==null){
      const id=idSchema.safeParse(target);
      if(!id.success) return apiError('notFound');
      const roster=await repository.roster(id.data);
      return roster ? json(roster) : apiError('notFound');
    }
    const [organizations,invitations]=await Promise.all([repository.list(),repository.invitations()]);
    return json({actorId,organizations,invitations});
  });
}

export function POST(request:Request) {
  return withAccountMutation(request,organizationActionSchema,async(actorId,action)=>{
    if(!deploymentPolicy().organizations) return apiError('notFound');
    const result=await organizationRepository(getDatabase(),actorId).mutate(action);
    return result.status==='saved' ? json({id:result.id},action.action==='create'?201:200) : apiError(result.status);
  });
}
