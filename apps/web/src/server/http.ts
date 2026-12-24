import { isOrganizationPrincipal, mayManage, type ApiError, type WorkspaceAccess } from '@overdot/core';
import { deploymentPolicy, webConfig } from '@overdot/core/config';
import { organizationAccess, workspaceRepository } from '@overdot/db/workspace';
import { type ZodType } from 'zod';
import { activeWorkspace, getAuth, getDatabase } from './context';

const statusByError: Record<ApiError, number> = {
  unauthenticated: 401,
  forbidden: 403,
  invalid: 400,
  unreadableDocument: 422,
  trialUnavailable: 422,
  notFound: 404,
  busy: 409,
  idempotencyConflict: 409,
  revisionConflict: 409,
  providerUnavailable: 409,
  unexpected: 500,
};

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

export const apiError = (error: ApiError) => json({ error }, statusByError[error]);

export async function readJson(request: Request) {
  if (request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json') return undefined;
  const reader = request.body?.getReader();
  if (!reader) return undefined;
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let body = '';
  let size = 0;
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.byteLength;
      if (size > 32_768) {
        await reader.cancel();
        return undefined;
      }
      body += decoder.decode(next.value, { stream: true });
    }
    return JSON.parse(body + decoder.decode()) as unknown;
  } catch {
    await reader.cancel().catch(() => undefined);
    return undefined;
  } finally {
    reader.releaseLock();
  }
}

export async function withAccount(request:Request,handler:(id:string,loginId:string)=>Promise<Response>) {
  try {
    const session=await getAuth().api.getSession({headers:request.headers});
    if(!session || isOrganizationPrincipal(session.user.id)) return apiError('unauthenticated');
    return await handler(session.user.id,session.session.id);
  } catch { console.error(JSON.stringify({event:'workspace_request_failed'})); return apiError('unexpected'); }
}

export function withAccountMutation<T>(request:Request,schema:ZodType<T>,handler:(id:string,data:T)=>Promise<Response>) {
  if(request.headers.get('origin')!==webConfig().origin) return apiError('forbidden');
  return withAccount(request,async(id)=>{
    const parsed=schema.safeParse(await readJson(request));
    return parsed.success ? handler(id,parsed.data) : apiError('invalid');
  });
}

export function scopeStillAuthorized(scope:WorkspaceAccess) {
  return scope.organizationId ? organizationAccess(getDatabase(),scope.actorId,scope.organizationId).then(Boolean) : Promise.resolve(true);
}

export function withWorkspace(request: Request, handler: (workspace: ReturnType<typeof workspaceRepository>, ownerId: string, scope:WorkspaceAccess, loginId:string) => Promise<Response>, policy:'manage'|'work'='manage') {
  return withAccount(request,async (actorId,loginId)=>{
    const scope=await activeWorkspace(actorId,request.headers);
    if (!scope) return apiError('forbidden');
    const deployment=deploymentPolicy();
    if(!deployment.localCoding && new URL(request.url).pathname.startsWith('/api/coding/')) return apiError('notFound');
    if (!['GET','HEAD'].includes(request.method)) {
      if(policy==='manage' && !mayManage(scope)) return apiError('forbidden');
      if(deployment.organizations && request.headers.get('x-overdot-workspace')!==(scope.organizationId??'personal')) return apiError('forbidden');
    }
    return handler(workspaceRepository(getDatabase(),scope.ownerId),scope.ownerId,scope,loginId);
  });
}

export function withMutation<T>(request: Request, schema: ZodType<T>, handler: (workspace: ReturnType<typeof workspaceRepository>, ownerId: string, data: T, scope:WorkspaceAccess, loginId:string) => Promise<Response>, policy:'manage'|'work'='manage') {
  if (request.headers.get('origin') !== webConfig().origin) return apiError('forbidden');
  return withWorkspace(request, async (workspace, ownerId, scope,loginId) => {
    const form = schema.safeParse(await readJson(request));
    if (!form.success) return apiError('invalid');
    return handler(workspace, ownerId, form.data,scope,loginId);
  },policy);
}
