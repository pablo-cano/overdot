import { setTimeout as delay } from 'node:timers/promises';
import { generationProviders, type GenerationProvider, type ModelConnectionState } from '@overdot/core';
import type { modelControl } from '@overdot/db/workspace';
import { generationCredential } from './provider-credentials';

const endpoints: Record<GenerationProvider, string> = {
  openrouter: 'https://openrouter.ai/api/v1/key',
  openai: 'https://api.openai.com/v1/models', anthropic: 'https://api.anthropic.com/v1/models?limit=100',
  google: 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=100', xai: 'https://api.x.ai/v1/models',
};

const record = (input: unknown): Record<string, unknown> | null => input && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : null;

async function jsonWithin(response: Response) {
  if (!response.body) return null;
  const fragments: Buffer[] = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 2_500_000) throw Error('Model catalog exceeds the response limit.');
    fragments.push(Buffer.from(chunk));
  }
  return record(JSON.parse(Buffer.concat(fragments).toString('utf8')));
}

export async function checkModels(provider: GenerationProvider, key: string, stop: AbortSignal, transport = globalThis.fetch): Promise<{ state: ModelConnectionState; ids: string[] }> {
  const headers: Record<string, string> = provider === 'anthropic' ? { 'x-api-key': key, 'anthropic-version': '2023-06-01' }
    : provider === 'google' ? { 'x-goog-api-key': key } : { Authorization: `Bearer ${key}` };
  const url = new URL(endpoints[provider]);
  const ordered = new Set<string>();
  const signal = AbortSignal.any([stop, AbortSignal.timeout(12_000)]);
  try {
    for (let page = 0; page < 3; page++) {
      const response = await transport(url.href, { method: 'GET', headers, redirect: 'error', signal });
      if (!response.ok) {
        await response.body?.cancel();
        return { state: response.status === 401 || response.status === 403 ? 'authentication' : response.status === 429 ? 'rateLimited' : 'unavailable', ids: [] };
      }
      const payload = await jsonWithin(response);
      if (provider === 'openrouter') {
        return record(payload?.data) ? { state: 'ready', ids: ['free'] } : { state: 'unavailable', ids: [] };
      }
      const items = (provider === 'google' ? payload?.models : payload?.data);
      if (!Array.isArray(items)) return { state: 'unavailable', ids: [] };
      for (const raw of items) {
        const item = record(raw);
        if (provider === 'google') {
          if (typeof item?.name === 'string' && item.name.startsWith('models/') && Array.isArray(item.supportedGenerationMethods) && item.supportedGenerationMethods.includes('generateContent')) ordered.add(item.name.slice(7));
        } else if (typeof item?.id === 'string') ordered.add(item.id);
      }
      const cursor = provider === 'google' ? payload?.nextPageToken : provider === 'anthropic' && payload?.has_more === true ? payload.last_id : undefined;
      if (typeof cursor !== 'string' || cursor.length < 1 || cursor.length > 500) break;
      url.searchParams.set(provider === 'google' ? 'pageToken' : 'after_id', cursor);
    }
    return { state: 'ready', ids: [...ordered].slice(0, 1000) };
  } catch { return { state: 'unavailable', ids: [] }; }
}

export async function refreshModelCatalog(control: ReturnType<typeof modelControl>, stop: AbortSignal) {
  while (!stop.aborted) {
    try {
      for (const provider of generationProviders) {
        if (stop.aborted) break;
        const key = generationCredential(provider);
        if (provider !== 'openai') await control.observeCredential(provider, !!key);
        const version = await control.pendingRefresh(provider);
        if (version === undefined) continue;
        const result = key ? await checkModels(provider, key, stop) : { state: 'noCredential' as const, ids: [] };
        if (!stop.aborted) await control.publishRefresh(version, result.state, Boolean(key), result.ids, provider);
      }
    } catch { console.warn(JSON.stringify({ event: 'model_catalog_check_unavailable' })); }
    await delay(3500, undefined, { signal: stop }).catch(() => undefined);
  }
}
