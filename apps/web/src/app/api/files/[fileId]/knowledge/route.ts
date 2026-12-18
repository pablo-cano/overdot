import { idSchema, knowledgeFieldsSchema, pdfPageSchema, projectLimits } from '@overdot/core';
import { knowledgeRepository } from '@overdot/db/workspace';
import { z } from 'zod';
import { getDatabase } from '@/server/context';
import { filesFor } from '@/server/files';
import { apiError, json, withMutation } from '@/server/http';

const requestSchema=z.strictObject({page:pdfPageSchema});
export function POST(request:Request,{params}:{params:Promise<{fileId:string}>}) {
  return withMutation(request,requestSchema,async (_,ownerId,{page})=>{
    const file=idSchema.safeParse((await params).fileId);
    if (!file.success) return apiError('notFound');
    const source=await filesFor(ownerId).pdfPage(file.data,page);
    if (!source?.projectId || !source.text) return apiError('notFound');
    const record=knowledgeFieldsSchema.parse({kind:'document',title:source.filename.slice(0,projectLimits.knowledgeTitle).trim(),
      body:source.text.slice(0,projectLimits.knowledgeBody).trim(),source:`overdot:file:${source.id}#page=${source.number} SHA-256:${source.sha256}${source.ocrLanguage?` OCR:${source.ocrLanguage}`:''}`});
    const saved=await knowledgeRepository(getDatabase(),ownerId,source.projectId).create(record);
    return saved?json(saved,201):apiError('notFound');
  });
}
