import { z } from 'zod';

export const researchLimits = { urls: 3, url: 640, download: 160_000, excerpt: 1800, title: 160, milliseconds: 4800 } as const;

export function canonicalResearchUrl(value: string) {
  if (value.length > researchLimits.url || /[\s\p{C}\\?#]/u.test(value)) return null;
  try {
    const url = new URL(value);
    const host = url.hostname;
    if (!/^https:\/\//iu.test(value) || url.protocol !== 'https:' || url.username || url.password || url.port || !host.includes('.') || host.length > 253 ||
      !host.split('.').every((part) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u.test(part)) || !/[a-z][a-z0-9-]*$/u.test(host.split('.').at(-1) ?? '') ||
      /(?:^|\.)(?:localhost|local|internal|test|invalid|example|onion|lan|home|arpa)$/u.test(host) || url.href.length > researchLimits.url) return null;
    return url.href;
  } catch { return null; }
}

const researchUrl = z.string().max(researchLimits.url).transform((url, context) => {
  const canonical = canonicalResearchUrl(url.trim());
  if (canonical) return canonical;
  context.addIssue({ code: 'custom', message: 'A public HTTPS URL without credentials, a query or a fragment is required.' });
  return z.NEVER;
});
export const researchUrlsSchema = z.array(researchUrl).min(1).max(researchLimits.urls).refine((urls) => new Set(urls).size === urls.length);
export const researchMedia = z.enum(['text/html', 'text/plain', 'text/markdown']);
const sourceText = (limit: number) => z.string().min(1).max(limit).refine((value) => !value.includes('\0'));
export const sourceContent = z.strictObject({ fetchedAt: z.iso.datetime(), media: researchMedia, sha256: z.hash('sha256'), excerpt: sourceText(researchLimits.excerpt), title: sourceText(researchLimits.title).nullable(), finalUrl: researchUrl.optional(), publishedAt: z.iso.date().optional() });
export const sourceState = z.enum(['pending', 'dispatched', 'unavailable', 'retrieved', 'uncertain']);
export const researchSourceSchema = z.strictObject({ citation: z.enum(['S1', 'S2', 'S3']), url: researchUrl, state: sourceState, content: sourceContent.nullable() });
export type SourceContent = z.infer<typeof sourceContent>;
export type ResearchSource = z.infer<typeof researchSourceSchema>;

export const searchLimits = { query: 220, results: 6, accountsPerMinute: 2, totalPerMinute: 8, concurrent: 2, bytes: 190_000, milliseconds: 5200 } as const;
export const publicSearchQuery = z.string().trim().min(3).max(searchLimits.query).regex(/^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}\p{Zs}.,'’\-()]{2,219}$/u).refine((value) => !/[a-f0-9]{24}|\d{10}/iu.test(value));
export const searchQueryInput = z.strictObject({ query: publicSearchQuery });
export const searchHitSchema = z.strictObject({ url: researchUrl, title: sourceText(researchLimits.title) });
export const searchHitsSchema = z.array(searchHitSchema).max(searchLimits.results);
export const searchEvidenceSchema = z.strictObject({ query: publicSearchQuery, state: z.enum(['searching', 'retrieving', 'completed', 'unavailable', 'uncertain']),
  hits: searchHitsSchema, sources: z.array(researchSourceSchema).max(researchLimits.urls),
  error: z.enum(['notConfigured', 'authentication', 'rateLimited', 'unavailable']).nullable(),
});
export type SearchEvidence = z.infer<typeof searchEvidenceSchema>;
export type SearchHit = z.infer<typeof searchHitSchema>;

export function deterministicSearchQuery(objective: string) {
  const query = objective.replace(/https?:\/\/\S+|\S+@\S+/giu, ' ').replace(/[^\p{L}\p{M}\p{N}\p{Zs}]/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, searchLimits.query).trim();
  return publicSearchQuery.safeParse(query).data ?? null;
}

export const reportFormats = ['markdown', 'text', 'json', 'csv'] as const;
export const reportFormat = z.enum(reportFormats);
export const reportRequest = z.strictObject({ format: reportFormat });
export const reportLimits = { bytes: 98_304, count: 128 } as const;
export const reportMetadata = z.strictObject({ id: z.uuid(), taskId: z.uuid(), attempt: z.int().positive(), format: reportFormat, sha256: z.hash('sha256'), bytes: z.int().min(1).max(reportLimits.bytes), createdAt: z.iso.datetime() });
export const reportPreview = z.strictObject({ report: reportMetadata, content: z.string().max(reportLimits.bytes) });
export type ReportFormat = z.infer<typeof reportFormat>;
export type ReportMetadata = z.infer<typeof reportMetadata>;