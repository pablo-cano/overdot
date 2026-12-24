import type { Locale } from './locales';
import { runtimeText } from './runtime-text';
import { z } from 'zod';
import { mediaLanguage, mediaFormats, mediaStatusSchema, type StillImageFormat } from './media';

export const documentFormats = ['pdf', 'docx', 'xlsx', 'pptx'] as const;
export const artifactFormats = ['text', 'markdown', 'json', 'csv', ...documentFormats, ...mediaFormats] as const;
export const artifactUploadFormats = artifactFormats;
export const artifactUploadFormatSchema = z.enum(artifactUploadFormats);
export const documentFormatSchema = z.enum(documentFormats);
export const artifactFormatSchema = z.enum(artifactFormats);
export type DocumentFormat = z.infer<typeof documentFormatSchema>;
export type ArtifactFormat = z.infer<typeof artifactFormatSchema>;

export const artifactLimits = { bytes: 4 * 1024 * 1024, count: 128, ownerBytes: 96 * 1024 * 1024, preview: 7200, promptExcerpt: 1500, name: 120, references: 3 } as const;
export const artifactMedia: Record<ArtifactFormat, { extension: string; mime: string }> = {
  text: { extension: 'txt', mime: 'text/plain' }, markdown: { extension: 'md', mime: 'text/markdown' }, json: { extension: 'json', mime: 'application/json' }, csv: { extension: 'csv', mime: 'text/csv' },
  pdf: { extension: 'pdf', mime: 'application/pdf' }, docx: { extension: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  xlsx: { extension: 'xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }, pptx: { extension: 'pptx', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
  png:{extension:'png',mime:'image/png'},jpeg:{extension:'jpg',mime:'image/jpeg'},wav:{extension:'wav',mime:'audio/wav'},
};

export const filenameSchema = z.string().trim().min(3).max(artifactLimits.name).regex(/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._()\-]*\.[a-zA-Z0-9]{2,5}$/u).refine((value) => !value.includes('..'));
export function artifactFormatFromName(name: string) {
  const checked = filenameSchema.safeParse(name);
  if(checked.success && checked.data.toLowerCase().endsWith('.jpeg')) return 'jpeg';
  return checked.success ? artifactFormats.find((format) => checked.data.toLowerCase().endsWith(`.${artifactMedia[format].extension}`)) : undefined;
}

const text = (max: number) => z.string().trim().min(1).max(max).refine((value) => !/[^\S \t\r\n]|[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(value.replace(/\p{Zs}/gu, ' ')));
export const citationSchema = z.enum(['S1', 'S2', 'S3']);
const columnTotals = z.array(z.int().min(0).max(7)).max(8).refine((values) => new Set(values).size === values.length);
const chartFields = z.strictObject({ title: text(90), labelColumn: z.int().min(0).max(7), valueColumn: z.int().min(0).max(7) });
const documentTableFields = z.strictObject({ title: text(96), headers: z.array(text(45)).min(1).max(8),
  rows: z.array(z.array(z.union([z.string().max(540).refine((value) => !value.includes('\0')), z.number().min(-1e12).max(1e12), z.null()])).min(1).max(8)).min(1).max(32),
  totalColumns: columnTotals.optional(),
  chart: chartFields.optional(),
});
export const documentTableSchema = documentTableFields.refine(({ headers, rows, totalColumns, chart }) => rows.every((row) => row.length === headers.length) && new Set(headers.map((header) => header.toLowerCase())).size === headers.length &&
  (!totalColumns || totalColumns.every((column) => column < headers.length && rows.every((row) => typeof row[column] === 'number'))) &&
  (!chart || (chart.labelColumn < headers.length && chart.valueColumn < headers.length && rows.length <= 8 && rows.every((row) => {
    const label = row[chart.labelColumn];
    return typeof label === 'string' && label.trim().length > 0 && label.length <= 40 && typeof row[chart.valueColumn] === 'number';
  }))));
export const documentSectionSchema = z.strictObject({ heading: text(96), paragraphs: z.array(text(2300)).max(6), bullets: z.array(text(240)).max(12) });
const documentFields = z.strictObject({ format: documentFormatSchema, title: text(130), filename: filenameSchema.optional(),
  sections: z.array(documentSectionSchema).max(8), tables: z.array(documentTableSchema).max(4), citations: z.array(citationSchema).max(3).refine((values) => new Set(values).size === values.length),
});
export const documentToolSchema = documentFields.extend({ filename: z.string().max(artifactLimits.name).nullable().describe('Plain filename with extension, letters and digits only, or null for automatic naming.'),
  tables: z.array(documentTableFields.extend({ totalColumns: columnTotals.nullable(), chart: chartFields.nullable() })).max(4),
});
export const documentRequestSchema = documentFields.refine((value) => (!!value.sections.length || !!value.tables.length) && (!value.filename || artifactFormatFromName(value.filename) === value.format))
  .refine((value) => JSON.stringify(value).length <= 27_000);
export const documentExportSchema = z.strictObject({ format: documentFormatSchema });
export type DocumentRequest = z.infer<typeof documentRequestSchema>;
export type DocumentCitation = { citation: z.infer<typeof citationSchema>; title: string; url: string; sha256: string };

export const pdfLimits = { pages: 32, pageText: 8000, resultCount: 20 } as const;
export const pdfPageSchema = z.int().min(1).max(pdfLimits.pages);
export const pdfQuerySchema = z.string().trim().min(2).max(120).refine((value)=>!/[\u0000-\u001f]/u.test(value) && /[\p{L}\p{N}]/u.test(value));
export const pdfInfoSchema = z.strictObject({pageCount:pdfPageSchema,status:z.enum(['text','noText']),imagePages:z.int().min(0).max(pdfLimits.pages)});
export const pdfPageTextSchema = z.strictObject({ number:pdfPageSchema, text:z.string().max(pdfLimits.pageText).refine((value)=>!value.includes('\0')), imageOnly:z.boolean() });
export const pdfExtractionSchema = z.strictObject({ pageCount:pdfPageSchema, status:z.enum(['text','noText']), pages:z.array(pdfPageTextSchema).min(1).max(pdfLimits.pages) }).refine(({pageCount,status,pages})=>pages.length===pageCount && pages.every((value,i)=>value.number===i+1 && (!value.imageOnly || !value.text)) && (status==='text')===pages.some(({text})=>!!text));
export type PdfExtraction = z.infer<typeof pdfExtractionSchema>;
export type PdfInfo = z.infer<typeof pdfInfoSchema>;
export const pdfSearchResultsSchema = z.array(z.strictObject({ id:z.uuid(), filename:filenameSchema, page:pdfPageSchema, excerpt:z.string().max(540) })).max(pdfLimits.resultCount);
export type PdfSearchResult = z.infer<typeof pdfSearchResultsSchema>[number];

export const artifactMetadataSchema = z.strictObject({ id: z.uuid(), filename: filenameSchema, format: artifactFormatSchema,
  origin: z.enum(['upload', 'generated']), bytes: z.int().min(1).max(artifactLimits.bytes), sha256: z.hash('sha256'), createdAt: z.iso.datetime(),
  projectId: z.uuid().nullable(), conversationId: z.uuid().nullable(), taskId: z.uuid().nullable(), turnId: z.uuid().nullable(),
  provenance: z.array(z.strictObject({ citation: citationSchema, title: z.string().max(160), url: z.string().max(640), sha256: z.hash('sha256') })).max(3),
  previewable: z.boolean(), pdf:pdfInfoSchema.nullable().optional(), extraction:mediaStatusSchema.nullable().optional(),
});
export const artifactListSchema = z.array(artifactMetadataSchema).max(artifactLimits.count);
export const artifactPreviewSchema = z.strictObject({ content: z.string().max(pdfLimits.pageText).nullable(), page:pdfPageSchema.optional(), pages:pdfPageSchema.optional(), imageOnly:z.boolean().optional(), ocrLanguage:mediaLanguage.nullable().optional() });
export type ArtifactMetadata = z.infer<typeof artifactMetadataSchema>;
export const documentPagesSchema = z.object({
  sha256: z.hash('sha256').optional(),
  fragments: z.array(z.object({
    page: pdfPageSchema, start: z.int().nonnegative(), end: z.int().positive().max(pdfLimits.pageText),
    digest: z.hash('sha256'),
  })).max(8).optional(),
  id:z.uuid(), pages:z.array(pdfPageSchema).min(1).max(4),
  unreadable:z.array(pdfPageSchema).max(pdfLimits.pages),
  omitted:z.array(pdfPageSchema).max(pdfLimits.pages),
  ocrPages:z.array(pdfPageSchema).max(4),
});
export type DocumentPages = z.infer<typeof documentPagesSchema>;
export type ArtifactContext = { fragments?: DocumentPages['fragments']; id: string; filename: string; excerpt: string; pages?: number[]; unreadable?:number[]; omitted?:number[]; ocrPages?:number[]; sha256?: string; image?:StillImageFormat; ocrLanguage?:Locale };
export const documentReceiptSchema = z.strictObject({ artifactId: z.uuid(), filename: filenameSchema, format: documentFormatSchema });
export type DocumentReceipt = z.infer<typeof documentReceiptSchema>;

export function documentFromResult(format: DocumentFormat, title: string, reply: string, sources: { citation: 'S1' | 'S2' | 'S3'; title: string; url: string; excerpt?: string }[], language: Locale): DocumentRequest {
  const t = runtimeText[language];
  const known = new Set(sources.map(({ citation }) => citation));
  const sanitized = reply.replace(/\[(S\d+)\]/gu, (marker, citation: string) => known.has(citation as 'S1' | 'S2' | 'S3') ? marker : t.unavailable);
  const paragraphs = Array.from({ length: Math.ceil(sanitized.length / 2100) }, (_, index) => sanitized.slice(index * 2100, (index + 1) * 2100).trim()).filter(Boolean);
  return { format, title: title.slice(0, 130).trim(), sections: [{ heading: t.findings, paragraphs, bullets: [] }],
    tables: sources.length ? [{ title: t.evidence, headers: [t.citation, t.source, t.details],
      rows: sources.map((source) => [`[${source.citation}]`, (source.title || source.url).slice(0, 540), (source.excerpt ?? source.url).slice(0, 540)]),
    }] : [], citations: sources.map(({ citation }) => citation),
  };
}

export const attachmentIds = z.array(z.uuid()).max(artifactLimits.references).refine((ids) => new Set(ids).size === ids.length);
export interface ArtifactStore {
  put(id: string, value: Uint8Array, ownerId?:string): Promise<void>;
  get(id: string, expected: number, ownerId?:string): Promise<Uint8Array | undefined>;
  remove(id: string, ownerId?:string): Promise<void>;
}