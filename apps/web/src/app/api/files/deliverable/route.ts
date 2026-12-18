import { artifactMedia, documentFormatSchema, documentFromResult, idSchema } from '@overdot/core';
import { artifactStorageEnabled } from '@overdot/core/config';
import { generateDocument } from '@overdot/documents';
import { z } from 'zod';
import { filesFor } from '@/server/files';
import { apiError, json, withMutation } from '@/server/http';

const input = z.strictObject({ id: idSchema, lane: z.enum(['task', 'turn']), format: documentFormatSchema });
let running = 0;

export function POST(request: Request) {
  return withMutation(request, input, async (_, ownerId, { id, lane, format }) => {
    if (!artifactStorageEnabled()) return apiError('forbidden');
    const files = filesFor(ownerId);
    const subject = { lane, id };
    const result = await files.context(subject, false, format);
    if (!result?.reply.trim()) return apiError('notFound');
    const existing = (await files.list(lane === 'task' ? { taskId: id } : { turnId: id })).find((file) => file.format === format);
    if (existing) return json(existing);
    if (running >= 2) return apiError('busy');
    running++;
    try {
      const plan = documentFromResult(format, result.title, result.reply, result.sources, result.locale);
      const document = await generateDocument(plan, result.sources, result.locale);
      const saved = await files.create({ origin: 'generated', subject, running: false }, { filename: `overdot-report.${artifactMedia[format].extension}`, format, ...document });
      return typeof saved === 'string' ? apiError(saved) : json(saved, 201);
    } catch { return apiError('invalid'); }
    finally { running--; }
  });
}
