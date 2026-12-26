import { idSchema, reviewInput, reviewCsv } from '@overdot/core';
import { saveReview, fieldReviews } from '@overdot/db/workspace';
import { writeWorkbook } from '@overdot/documents';
import { getDatabase } from '@/server/context';
import { apiError, withWorkspace, withMutation, json } from '@/server/http';
import { getPreferences } from '@/i18n/request';
import { getTranslations } from 'next-intl/server';

export function POST(request: Request) {
  return withMutation(request, reviewInput, async (_, owner, input, scope) => {
    if (owner !== scope.actorId) return apiError('forbidden');
    const result = await saveReview(getDatabase(), owner, input);
    return result ? json(result) : apiError('invalid');
  });
}
export function GET(request: Request) {
  return withWorkspace(request, async (_, owner, scope) => {
    if (owner !== scope.actorId) return apiError('forbidden');
    const params = new URL(request.url).searchParams;
    const id = idSchema.safeParse(params.get('id'));
    const format = params.get('format');
    if (!id.success || !['xlsx', 'csv', 'json'].includes(format ?? '')) return apiError('invalid');
    const [item] = await fieldReviews(getDatabase(), owner, { id: id.data });
    if (!item) return apiError('notFound');
    const t = await getTranslations('Fields');
    const headers = (['label', 'value', 'state', 'source', 'page', 'proof', 'digest', 'method'] as const).map((k) => t(k));
    const rows = item.fields.map((f) => [
      f.label,
      f.value,
      t(f.state),
      item.file,
      String(item.page),
      f.evidence
        .map((e) => e.line + ' · ' + e.source)
        .join('\n')
        .slice(0, 540),
      item.digest,
      f.ocr ? 'OCR' : 'PDF',
    ]);
    const body =
      format === 'xlsx'
        ? Uint8Array.from(
            await writeWorkbook(
              {
                title: item.name,
                format: 'xlsx',
                tables: [{ title: item.name, headers, rows }],
                sections: [],
                citations: [],
              },
              [],
              (await getPreferences()).locale,
            ),
          )
        : format === 'csv'
          ? '\uFEFF' + reviewCsv([headers, ...rows])
          : JSON.stringify(item, null, 2);
    return new Response(body, {
      headers: {
        'Content-Type':
          format === 'xlsx'
            ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
            : format === 'csv'
              ? 'text/csv; charset=utf-8'
              : 'application/json',
        'Content-Disposition': `attachment; filename="review.${format}"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  });
}
