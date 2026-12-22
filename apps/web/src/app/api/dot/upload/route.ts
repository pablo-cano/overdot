import {
  artifactFormatFromName,
  artifactLimits,
  artifactUploadFormatSchema,
  createConversationSchema,
  filenameSchema,
  isStillImage,
} from '@overdot/core';
import { artifactStorageEnabled, webConfig } from '@overdot/core/config';
import { configuredStore } from '@overdot/db';
import { inspectArtifact, inspectPdf, normalizeImage } from '@overdot/documents';
import { getPreferences } from '@/i18n/request';
import { modelPermission } from '@/server/context';
import { readUpload } from '@/server/files';
import { apiError, json, withWorkspace } from '@/server/http';

let processing = 0;
export function POST(request: Request) {
  if (request.headers.get('origin') !== webConfig().origin || !artifactStorageEnabled())
    return apiError('forbidden');
  return withWorkspace(request, async (workspace, owner, access) => {
    const store = configuredStore();
    if (!store) return apiError('forbidden');
    if (processing >= 3) return apiError('busy');
    processing++;
    try {
      const bytes = await readUpload(request, artifactLimits.bytes + 32769);
      const split = bytes?.indexOf(10) ?? -1;
      if (!bytes || split < 1 || split > 32768) return apiError('invalid');
      let raw: unknown;
      try {
        raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, split)));
      } catch {
        return apiError('invalid');
      }
      const data = createConversationSchema.safeParse(raw).data;
      const filename = filenameSchema.safeParse(new URL(request.url).searchParams.get('filename')).data;
      if (!filename || !data?.requestId || data.searchWeb || data.project || data.attachmentIds?.length)
        return apiError('invalid');
      const format = artifactUploadFormatSchema.safeParse(artifactFormatFromName(filename)).data;
      const body = bytes.subarray(split + 1);
      if (!format || format === 'wav' || !body.length || body.length > artifactLimits.bytes)
        return apiError('invalid');
      const pdf = format === 'pdf' ? await inspectPdf(body, request.signal) : undefined;
      if (pdf === 'busy') return apiError('busy');
      const inspected =
        format === 'pdf'
          ? pdf && { excerpt: pdf.pages.find((p) => p.text)?.text ?? null }
          : isStillImage(format)
            ? (await normalizeImage(format, body)) && { excerpt: null }
            : await inspectArtifact(format, body);
      if (request.signal.aborted) return apiError('invalid');
      if (!inspected || (!isStillImage(format) && !inspected.excerpt)) return apiError('unreadableDocument');
      const { locale } = await getPreferences();
      const result = await workspace.createConversation(
        data.agentId,
        data.prompt,
        locale,
        await modelPermission(owner),
        undefined,
        false,
        { withoutMemory:data.withoutMemory, initiatorId: access.organizationId ? access.actorId : undefined, documentFormat: data.documentFormat },
        {
          requestId: data.requestId,
          upload: { store, file: { format, filename, bytes: body, pdf, excerpt: inspected.excerpt } },
        },
      );
      return 'error' in result ? apiError(result.error) : json(result, 201);
    } finally {
      processing--;
    }
  });
}
