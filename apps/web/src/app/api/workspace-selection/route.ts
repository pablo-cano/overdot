import { workspaceSelectionSchema } from '@overdot/core';
import { deploymentPolicy, webConfig } from '@overdot/core/config';
import { organizationAccess } from '@overdot/db/workspace';
import { NextResponse } from 'next/server';
import { getDatabase, workspaceCookie } from '@/server/context';
import { apiError, withAccountMutation } from '@/server/http';

export function POST(request:Request) {
  return withAccountMutation(request,workspaceSelectionSchema,async(actorId,{organizationId})=>{
    if(!deploymentPolicy().organizations) return apiError('notFound');
    if(organizationId && !await organizationAccess(getDatabase(),actorId,organizationId)) return apiError('notFound');
    const response=NextResponse.json({saved:true},{headers:{'Cache-Control':'private, no-store'}});
    response.cookies.set(workspaceCookie(),organizationId??'',{path:'/',httpOnly:true,sameSite:'lax',secure:webConfig().origin.startsWith('https:'),maxAge:organizationId?60*60*24*7:0});
    return response;
  });
}
