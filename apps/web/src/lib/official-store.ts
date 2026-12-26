import { localeSchema, publicIssue, recipeSchema, type Locale, type Release } from '@overdot/core';
import { z } from 'zod';

export const officialStore = 'https://overdot.dev/store';
export const recipeBytes = 24000;
const maxBytes = 256 * 1024;
const entry = z.strictObject({
  series: z.uuid(),
  revision: z.int().positive().max(2147483647),
  recipe: recipeSchema.refine(recipe => !publicIssue(recipe) &&
    new TextEncoder().encode(JSON.stringify(recipe, null, 2)).length <= recipeBytes),
});

export const catalogSchema = z.strictObject({
  version: z.literal(2),
  locale: localeSchema,
  items: z.array(entry).min(1).max(64),
}).refine(data => new Set(data.items.map(item => item.series)).size === data.items.length);

export function catalogRows(data: z.infer<typeof catalogSchema>): Release[] {
  return data.items.map(item => ({ ...item, created: null, installed: 0 }));
}

async function fetchPage(locale: Locale, page: number, signal: AbortSignal) {
  const path = page === 1 ? '/catalog/v2/' : '/catalog/v2/' + page + '/';
  const response = await fetch(officialStore + path + localeSchema.parse(locale), {
    credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', signal,
  });
  const reader = response.body?.getReader();
  if (!reader || response.status !== 200 || response.headers.get('content-type')?.split(';')[0] !== 'application/json') {
    await reader?.cancel();
    throw Error('Catalog unavailable');
  }
  const bytes = new Uint8Array(maxBytes);
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (length + value.length > maxBytes) {
      await reader.cancel();
      throw Error('Catalog too large');
    }
    bytes.set(value, length);
    length += value.length;
  }
  const catalog = catalogSchema.parse(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length))));
  if (catalog.locale !== locale) throw Error('Unexpected catalog locale');
  return { rows: catalogRows(catalog), pages: response.headers.get('X-Overdot-Catalog-V2-Pages') };
}

export async function fetchOfficialCatalog(locale: Locale) {
  const signal = AbortSignal.timeout(10000);
  const first = await fetchPage(locale, 1, signal);
  const count = first.pages ?? '1';
  if (!/^[1-3]$/u.test(count)) throw Error('Invalid catalog page count');
  const rows = first.rows;
  for (let page = 2; page <= Number(count); page++) {
    const next = await fetchPage(locale, page, signal);
    if (next.pages !== count) throw Error('Inconsistent catalog page count');
    rows.push(...next.rows);
  }
  if (new Set(rows.map(row => row.series)).size !== rows.length) throw Error('Duplicate catalog series');
  return rows;
}
