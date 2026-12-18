import { idSchema, pdfQuerySchema } from '@overdot/core';
import { z } from 'zod';
import { projectRepository } from '@overdot/db/workspace';
import { filesFor } from '@/server/files';
import { getDatabase } from '@/server/context';
import { apiError, json, withWorkspace } from '@/server/http';

const input=z.strictObject({projectId:idSchema,q:pdfQuerySchema});
export function GET(request:Request) {
  return withWorkspace(request,async (_,ownerId)=>{
    const parsed=input.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success) return apiError('invalid');
    const {projectId,q}=parsed.data;
    if (!await projectRepository(getDatabase(),ownerId).find(projectId)) return apiError('notFound');
    return json(await filesFor(ownerId).searchPdf(projectId,q));
  });
}
