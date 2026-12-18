import { closeSync, constants, fstatSync, openSync, readFileSync } from 'node:fs';
import { canonicalResearchUrl, publicSearchQuery, searchHitSchema, searchLimits, type SearchEvidence, type SearchHit } from '@overdot/core';
import { webSearchEnabled } from '@overdot/core/config';
import type { DiscoveryQueue, DiscoverySubject } from '@overdot/db/queue';
import type { ResearchFetch } from './research';

export type SearchProvider = (query: string, signal: AbortSignal) => Promise<{ hits: SearchHit[]; error: SearchEvidence['error'] }>;
export type DiscoverForRun = (subject: DiscoverySubject, signal: AbortSignal) => ResearchTool;
export type ResearchTool = (query: string) => Promise<SearchEvidence | null>;
const endpoint = 'https://api.search.brave.com/res/v1/web/search';

export function braveSearch(key: string, transport: typeof fetch = globalThis.fetch): SearchProvider {
  return async (query, stop) => {
    const unavailable = { hits: [], error: 'unavailable' as const };
    if (!publicSearchQuery.safeParse(query).success) return unavailable;
    const url = new URL(endpoint);
    url.search = new URLSearchParams({ q: query, count: String(searchLimits.results), safesearch: 'strict', result_filter: 'web', text_decorations: 'false' }).toString();
    const signal = AbortSignal.any([stop, AbortSignal.timeout(searchLimits.milliseconds)]);
    try {
      const response = await transport(url.href, { method: 'GET', redirect: 'error', credentials: 'omit', signal,
        headers: { Accept: 'application/json', 'X-Subscription-Token': key },
      });
      if (!response.ok || response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json' || !response.body) {
        await response.body?.cancel();
        return { hits: [], error: response.status === 401 || response.status === 403 ? 'authentication' : response.status === 429 ? 'rateLimited' : 'unavailable' };
      }
      let size = 0;
      const parts: Buffer[] = [];
      const reader = response.body.getReader();
      try {
        for (;;) {
          signal.throwIfAborted();
          const part = await reader.read();
          if (part.done) break;
          size += part.value.byteLength;
          if (size > searchLimits.bytes) { await reader.cancel(); return unavailable; }
          parts.push(Buffer.from(part.value));
        }
      } finally { reader.releaseLock(); }
      const result = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(parts))) as { type?: unknown; web?: { results?: unknown } };
      if (result?.type !== 'search' || (result.web && !Array.isArray(result.web.results))) return unavailable;
      const hits: SearchHit[] = [];
      for (const raw of Array.isArray(result.web?.results) ? result.web.results.slice(0, searchLimits.results) : []) {
        if (!raw || typeof raw.url !== 'string' || typeof raw.title !== 'string') continue;
        const url = canonicalResearchUrl(raw.url);
        if (!url || hits.some((hit) => hit.url === url)) continue;
        const title = raw.title.slice(0, 1000).replace(/<[^>]*>|\p{C}/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, 160).trim();
        const hit = searchHitSchema.safeParse({ url, title });
        if (hit.success) hits.push(hit.data);
      }
      return { hits, error: null };
    } catch { return unavailable; }
  };
}

export function braveCredential(): string | undefined {
  const path = process.env.OVERDOT_BRAVE_KEY_FILE;
  if (!path || !path.startsWith('/')) return undefined;
  let fd: number | undefined;
  try {
    fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
    const file = fstatSync(fd);
    if (!file.isFile() || file.size < 8 || file.size > 256) return undefined;
    const key = readFileSync(fd, 'utf8').trim();
    return /^[A-Za-z0-9._\-]{8,180}$/u.test(key) ? key : undefined;
  } catch { return undefined; }
  finally { if (fd !== undefined) closeSync(fd); }
}

export function configuredSearch(): SearchProvider | undefined {
  const credential=webSearchEnabled()?braveCredential():undefined;
  return credential?braveSearch(credential):undefined;
}

export function researchTool(queue: DiscoveryQueue, subject: DiscoverySubject, search: SearchProvider | undefined, fetchSource: ResearchFetch, signal: AbortSignal): ResearchTool {
  let attempted = false;
  return async (query) => {
    signal.throwIfAborted();
    if (attempted) return null;
    attempted = true;
    const id = await queue.reserve(subject, query);
    if (!id) return null;
    signal.throwIfAborted();
    const discovered = search ? await search(query, signal) : { hits: [], error: 'notConfigured' as const };
    signal.throwIfAborted();
    let evidence = await queue.discover(subject, id, discovered.hits, discovered.error);
    if (!evidence || evidence.state !== 'retrieving') return evidence;
    for (let index = 0; index < evidence.sources.length; index++) {
      signal.throwIfAborted();
      const source = await queue.source(subject, id, index);
      if (!source) return null;
      signal.throwIfAborted();
      const content = await fetchSource(source.url, signal);
      signal.throwIfAborted();
      evidence = await queue.receive(subject, id, index, content);
      if (!evidence) return null;
    }
    return evidence;
  };
}
