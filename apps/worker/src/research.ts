import { createHash } from 'node:crypto';
import { Resolver } from 'node:dns/promises';
import { request } from 'node:https';
import { isIPv4 } from 'node:net';
import { canonicalResearchUrl, researchLimits, researchMedia, sourceContent, type SourceContent } from '@overdot/core';
import { parse, type DefaultTreeAdapterTypes as Html } from 'parse5';

export type ResearchFetch = (url: string, signal: AbortSignal) => Promise<SourceContent | null>;
type Page = { status?: number; media?: string; encoding?: string; length?: string; location?: string; body: AsyncIterable<Uint8Array>; close: () => void };
type ResearchTransport = { resolve: (host: string, signal: AbortSignal) => Promise<string[]>; request: (url: URL, ip: string, signal: AbortSignal) => Promise<Page> };

export function publicIpv4(address: string) {
  if (!isIPv4(address)) return false;
  const [a = 0, b = 0, c = 0] = address.split('.').map(Number);
  return a > 0 && a < 224 && a !== 10 && a !== 127 && address !== '168.63.129.16' &&
    !(a === 100 && b >= 64 && b < 128) && !(a === 169 && b === 254) && !(a === 172 && b >= 16 && b < 32) &&
    !(a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)) || (b === 88 && c === 99) || (b === 31 && c === 196) || (b === 52 && c === 193) || (b === 175 && c === 48))) &&
    !(a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) && !(a === 203 && b === 0 && c === 113);
}

const network: ResearchTransport = {
  async resolve(host, signal) {
    const resolver = new Resolver({ timeout: 1250, tries: 1 });
    const stop = () => resolver.cancel();
    signal.throwIfAborted();
    signal.addEventListener('abort', stop, { once: true });
    try { return await resolver.resolve4(host); }
    finally { signal.removeEventListener('abort', stop); }
  },
  request: (url, address, signal) => new Promise<Page>((resolve, reject) => {
    const fetching = request({
      hostname: address, port: 443, path: url.pathname, method: 'GET', agent: false, family: 4, signal, maxHeaderSize: 8192, rejectUnauthorized: true, servername: url.hostname,
      headers: { host: url.hostname, accept: 'text/html, text/plain, text/markdown', 'accept-encoding': 'identity', 'user-agent': 'Overdot-Research/1' },
    }, (incoming) => {
      incoming.on('error', reject);
      resolve({ status: incoming.statusCode, media: incoming.headers['content-type'], encoding: incoming.headers['content-encoding'],
        length: incoming.headers['content-length'], location: incoming.headers.location, body: incoming, close: () => incoming.destroy(),
      });
    });
    fetching.on('error', reject);
    fetching.end();
  }),
};

const normalized = (text: string, limit: number) => text.replace(/\s+/gu, ' ').replace(/\p{C}/gu, '').trim().slice(0, limit).replace(/[\uD800-\uDBFF]$/u, '').trim();
const omitted = new Set(['script', 'style', 'head', 'link', 'meta', 'template', 'noscript', 'iframe', 'object', 'embed', 'svg', 'math', 'form', 'input', 'textarea', 'button', 'nav', 'footer']);
const boundaries = new Set(['p', 'div', 'section', 'article', 'main', 'li', 'br', 'tr', 'td', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);

function htmlText(input: string) {
  const pending: (Html.Node | ' ')[] = [parse(input, { scriptingEnabled: false })];
  const fragments: string[] = [];
  let length = 0;
  let title: string | null = null;
  let publishedAt: string | undefined;
  while (pending.length && fragments.length < 4000 && length < 9000) {
    const node = pending.pop();
    if (!node) continue;
    if (node === ' ') { fragments.push(node); continue; }
    if ('value' in node && node.nodeName === '#text') { fragments.push(node.value); length += node.value.length; continue; }
    if ('tagName' in node) {
      if (node.tagName === 'head') {
        const heading = node.childNodes.find((child) => 'tagName' in child && child.tagName === 'title');
        if (heading && 'childNodes' in heading) title = normalized(heading.childNodes.map((part) => 'value' in part ? part.value : '').join(''), researchLimits.title) || null;
        const dates = node.childNodes.flatMap((child) => 'tagName' in child && child.tagName === 'meta' && child.attrs.some(({ name, value }) => name === 'property' && value === 'article:published_time')
          ? [child.attrs.find(({ name }) => name === 'content')?.value ?? ''] : []);
        if (dates.length === 1 && /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2}))?$/u.test(dates[0]!)) {
          const day = dates[0]!.slice(0, 10);
          const parsed = new Date(`${day}T00:00:00Z`);
          if (Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === day && Number.isFinite(Date.parse(dates[0]!)) && day <= new Date().toISOString().slice(0, 10)) publishedAt = day;
        }
      }
      if (omitted.has(node.tagName) || node.attrs.some(({ name, value }) => name === 'hidden' || (name === 'aria-hidden' && value === 'true'))) continue;
    }
    if (!('childNodes' in node)) continue;
    if ('tagName' in node && boundaries.has(node.tagName)) { fragments.push(' '); pending.push(' '); }
    for (let index = node.childNodes.length - 1; index >= 0; index--) pending.push(node.childNodes[index]!);
  }
  return { title, excerpt: normalized(fragments.join(''), researchLimits.excerpt), ...(publishedAt ? { publishedAt } : {}) };
}

export async function fetchResearch(raw: string, stop: AbortSignal, transport = network): Promise<SourceContent | null> {
  const canonical = canonicalResearchUrl(raw);
  if (!canonical) return null;
  let url = new URL(canonical);
  const hostname = url.hostname;
  const signal = AbortSignal.any([stop, AbortSignal.timeout(researchLimits.milliseconds)]);
  let page: Page | undefined;
  try {
    signal.throwIfAborted();
    for (let hop = 0; hop <= 2; hop++) {
      const addresses = await transport.resolve(url.hostname, signal);
      if (!addresses.length || addresses.length > 16 || addresses.some((address) => !publicIpv4(address))) return null;
      signal.throwIfAborted();
      page = await transport.request(url, addresses[0]!, signal);
      if (![301, 302, 303, 307, 308].includes(page.status ?? 0)) break;
      if (hop === 2 || !page.location || /[\s\p{C}\\?#]/u.test(page.location)) return null;
      const next = new URL(page.location, url);
      if (next.hostname !== hostname || !canonicalResearchUrl(next.href) || next.href === url.href) return null;
      page.close();
      page = undefined;
      url = next;
    }
    if (!page) return null;
    const mime = page.media?.split(';', 1)[0]?.trim().toLowerCase();
    const media = researchMedia.safeParse(mime);
    if (page.status !== 200 || !media.success || (page.encoding && page.encoding.toLowerCase() !== 'identity') ||
      (page.length && (!/^\d{1,8}$/u.test(page.length) || Number(page.length) > researchLimits.download))) return null;
    let size = 0;
    const parts: Buffer[] = [];
    for await (const chunk of page.body) {
      signal.throwIfAborted();
      size += chunk.length;
      if (size > researchLimits.download) return null;
      parts.push(Buffer.from(chunk));
    }
    if (!size || (page.length && Number(page.length) !== size)) return null;
    const bytes = Buffer.concat(parts);
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const extracted = media.data === 'text/html' ? htmlText(text) : { title: null, excerpt: normalized(text, researchLimits.excerpt) };
    signal.throwIfAborted();
    if (!extracted.excerpt) return null;
    return sourceContent.parse({ ...extracted, finalUrl: url.href, fetchedAt: new Date().toISOString(), media: media.data, sha256: createHash('sha256').update(bytes).digest('hex') });
  } catch { return null; }
  finally { page?.close(); }
}