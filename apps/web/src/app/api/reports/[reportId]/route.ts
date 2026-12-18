import { idSchema } from '@overdot/core';
import { reportMedia, taskReportRepository } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, json, withWorkspace } from '@/server/http';

export function GET(request: Request, { params }: { params: Promise<{ reportId: string }> }) {
  return withWorkspace(request, async (_, ownerId) => {
    const { reportId } = await params;
    if (!idSchema.safeParse(reportId).success) return apiError('notFound');
    const result = await taskReportRepository(getDatabase(), ownerId).read(reportId);
    if (!result) return apiError('notFound');
    if (new URL(request.url).searchParams.get('preview') === '1') return json(result);
    const { mime, extension } = reportMedia[result.report.format];
    return new Response(result.content, { headers: {
      'Cache-Control': 'private, no-store', 'Content-Type': `${mime}; charset=utf-8`, 'Content-Length': String(result.report.bytes),
      'Content-Disposition': `attachment; filename="overdot-${result.report.taskId}.${extension}"`, 'Content-Security-Policy': "default-src 'none'; sandbox",
      'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin',
    } });
  });
}
