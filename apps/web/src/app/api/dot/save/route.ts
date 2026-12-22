import { idSchema } from '@overdot/core';
import { artifactStorageEnabled } from '@overdot/core/config';
import { inspectPdf } from '@overdot/documents';
import { z } from 'zod';
import { filesFor } from '@/server/files';
import { apiError, json, withMutation } from '@/server/http';

const copy = z.strictObject({ file: idSchema, conversation: idSchema, project: idSchema });
export function POST(request: Request) {
  return withMutation(request, copy, async (_, owner, { file, conversation, project }, scope) => {
    if (!artifactStorageEnabled()) return apiError('forbidden');
    const storage = filesFor(owner);
    const source = await storage.read(file);
    if (!source || source.metadata.origin !== 'upload' || source.metadata.conversationId !== conversation)
      return apiError('notFound');
    const { format, filename } = source.metadata;
    const pdf = format === 'pdf' ? await inspectPdf(Buffer.from(source.bytes), request.signal) : undefined;
    if (pdf === 'busy') return apiError('busy');
    if ((format === 'pdf' && !pdf) || request.signal.aborted) return apiError('invalid');
    const stored = await storage.create(
      { origin: 'upload', projectId: project, uploaderId: scope.actorId },
      { bytes: source.bytes, excerpt: source.excerpt, format, filename, pdf },
    );
    return typeof stored === 'string' ? apiError(stored) : json(stored, 201);
  });
}
