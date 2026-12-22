import { artifactFormatFromName, artifactUploadFormatSchema, filenameSchema, idSchema, isStillImage } from '@overdot/core';
import { artifactStorageEnabled, webConfig } from '@overdot/core/config';
import { inspectArtifact, inspectPdf, inspectWave, normalizeImage } from '@overdot/documents';
import { z } from 'zod';
import { filesFor, readUpload } from '@/server/files';
import { apiError, json, withWorkspace } from '@/server/http';

const scope = { projectId: idSchema.optional(), conversationId: idSchema.optional() };
const filters = z.strictObject({ ...scope, taskId: idSchema.optional(), turnId: idSchema.optional() });
const descriptor = z.strictObject({ ...scope, forChat: z.literal('1').optional(), requestId: idSchema.optional(), filename: filenameSchema });
let uploads = 0;

export function GET(request: Request) {
  return withWorkspace(request, async (_, ownerId) => {
    const parsed = filters.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    return parsed.success ? json(await filesFor(ownerId).list(parsed.data)) : apiError('invalid');
  });
}

export function POST(request: Request) {
  if (request.headers.get('origin') !== webConfig().origin || !artifactStorageEnabled()) return apiError('forbidden');
  return withWorkspace(request, async (_, ownerId, access) => {
    const parsed = descriptor.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success || (!parsed.data.projectId && !parsed.data.conversationId)) return apiError('invalid');
    const { filename, requestId, forChat, ...scope } = parsed.data;
    const candidate = artifactUploadFormatSchema.safeParse(artifactFormatFromName(filename));
    if (!candidate.success) return apiError('invalid');
    const format = candidate.data;
    const files=filesFor(ownerId);
    if (!await files.canUpload(scope)) return apiError('notFound');
    if (uploads >= 3) return apiError('busy');
    uploads++;
    try {
      const bytes = await readUpload(request);
      if (!bytes) return apiError('invalid');
      const pdf = format==='pdf' ? await inspectPdf(bytes,request.signal) : undefined;
      if (pdf==='busy') return apiError('busy');
      const validation = format==='pdf' ? pdf && { excerpt:pdf.pages.find(({text})=>!!text)?.text ?? null }
        : isStillImage(format) ? await normalizeImage(format,bytes) && {excerpt:null}
        : format==='wav' ? inspectWave(bytes) && {excerpt:null} : await inspectArtifact(format, bytes);
      if (!validation || request.signal.aborted) return apiError('invalid');
      if (forChat && !isStillImage(format) && !validation.excerpt?.trim()) return apiError('unreadableDocument');
      const result = await files.create({ origin: 'upload', ...scope, requestId, uploaderId:access.actorId }, { filename, format, bytes, excerpt: validation.excerpt, pdf });
      return typeof result === 'string' ? apiError(result) : json(result, 201);
    } finally { uploads--; }
  });
}
