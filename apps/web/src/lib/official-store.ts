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

export async function fetchOfficialCatalog(locale: Locale) {
  const response = await fetch(officialStore + '/catalog/v2/' + localeSchema.parse(locale), {
    credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', signal: AbortSignal.timeout(10000),
  });
  const reader = response.body?.getReader();
  if (!reader || !response.ok || response.headers.get('content-type')?.split(';')[0] !== 'application/json') {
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
  return catalogRows(catalog);
}
