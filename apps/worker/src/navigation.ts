import { createHash, createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { canonicalResearchUrl, sourceContent, researchLimits } from '@overdot/core';
import { navigationAllowed } from '@overdot/core/config';
import type { TaskQueue, ClaimedTask } from '@overdot/db/queue';
import type { BrowserContext, Page } from 'playwright-core';

type State = Awaited<ReturnType<BrowserContext['storageState']>>;
type Transport = (url: URL, headers: Headers, signal: AbortSignal) => Promise<Response>;
export const blocked =
  /(?:^|[/?&=_-])(?:delete|remove|checkout|logout|subscribe|unsubscribe|confirm|send|publish|pay|purchase|transfer|signout|borrar|eliminar|pagar|enviar)(?:[/?&=_.-]|$)/iu;
const tidy = (s: string) => s.replace(/[\p{C}\s]+/gu, ' ').trim();
export const tokens = (s: string) => new Set(s.toLowerCase().match(/[\p{L}\d]{3,48}/gu) ?? []);
export function score(wanted: Set<string>, content: string) {
  return [...tokens(content)].filter((s) => wanted.has(s)).length;
}

export function profileCipher<T=State>(key: string, binding: string) {
  const bytes = Buffer.from(key, 'base64');
  if (bytes.length !== 32) throw Error('Missing navigation key');
  const aad = Buffer.from(binding);
  return {
    seal(state: T) {
      const text = JSON.stringify(state);
      if (Buffer.byteLength(text) > 131072) throw Error('Profile too large');
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', bytes, iv);
      cipher.setAAD(aad);
      return Buffer.concat([iv, cipher.update(text), cipher.final(), cipher.getAuthTag()]).toString('base64');
    },
    open(data: string): T {
      const sealed = Buffer.from(data, 'base64');
      const cipher = createDecipheriv('aes-256-gcm', bytes, sealed.subarray(0, 12));
      cipher.setAAD(aad);
      cipher.setAuthTag(sealed.subarray(-16));
      return JSON.parse(
        Buffer.concat([cipher.update(sealed.subarray(12, -16)), cipher.final()]).toString('utf8'),
      ) as T;
    },
  };
}

export async function observe(page: Page, quoted?: string) {
  if (quoted) {
    const filter = page.locator('input[type="search"]:visible,input[role="searchbox"]:visible').first();
    if (await filter.count()) {
      await filter.fill(quoted, { timeout: 1000 });
      await page.waitForTimeout(300);
      const button = filter
        .locator('..')
        .locator(':scope > button[type="button"]:visible:not([form]):not([formaction])')
        .filter({
          hasText:
            /^\s*(?:search|filter|buscar|filtrar|suchen|filtern|rechercher|filtrer|cerca|filtra|검색|필터)\s*$/iu,
        });
      if ((await button.count()) === 1 && !(await button.evaluate((el) => el.closest('form') !== null))) {
        const rendered = await page.locator('body').innerText({ timeout: 2000 });
        if (!rendered.toLowerCase().includes(quoted.toLowerCase())) {
          await button.click({ timeout: 1000 });
          await page.waitForTimeout(300);
        }
      }
    }
  }
  const text = tidy(await page.locator('body').innerText({ timeout: 2000 })).slice(0, 40000);
  const title = tidy(await page.title()).slice(0, researchLimits.title);
  const links = await page.locator('a[href]').evaluateAll((nodes) =>
    nodes.slice(0, 80).map((a) => ({
      label: (a.textContent ?? '').slice(0, 120),
      href: (a as HTMLAnchorElement).href.slice(0, 641),
    })),
  );
  return { text, title, links };
}

export async function guardedPage(
  context: BrowserContext,
  origin: string,
  signal: AbortSignal,
  fetchPage: Transport,
  live?: {
    dynamic?:boolean;
    login: () => boolean;
    redirect?: string;
    submit: (url: URL, headers: Headers, body: string) => Promise<Response>;
  },
) {
  let requests = 0,
    documents = 0,
    total = 0;
  const valid = (u: URL) => {
    try {
      return (
        u.origin === origin &&
        u.href.length <= 1024 &&
        !u.username &&
        !u.password &&
        !blocked.test(decodeURIComponent(u.href))
      );
    } catch {
      return false;
    }
  };
  await context.routeWebSocket('**/*', (ws) => ws.close());
  const page = await context.newPage();
  context.on('page', (tab) => {
    if (tab !== page) void tab.close().catch(() => undefined);
  });
  page.on('dialog', (dialog) => void dialog.dismiss().catch(() => undefined));
  await context.route('**/*', async (route) => {
    try {
      const req = route.request(),
        url = new URL(req.url());
      if (
        signal.aborted ||
        ++requests > (live ? 320 : 48) ||
        (req.method() !== 'GET' &&
          !(
            live?.login() && !live.dynamic &&
            req.method() === 'POST' &&
            req.isNavigationRequest() &&
            process.env.OVERDOT_LOGIN_URLS?.split(',').includes(url.href)
          )) ||
        !valid(url) ||
        req.frame() !== page.mainFrame() ||
        !['document', 'script', 'stylesheet', 'xhr', 'fetch'].includes(req.resourceType())
      )
        throw Error('Blocked request');
      if (req.isNavigationRequest() && (++documents > (live ? 40 : 4) || !canonicalResearchUrl(url.href)))
        throw Error('Blocked navigation');
      const headers = new Headers({ accept: '*/*' });
      const cookie = await req.headerValue('cookie');
      if (cookie) headers.set('cookie', cookie);
      let response: Response;
      if (live && req.method() === 'POST') {
        const data = req.postData();
        if (
          !data ||
          data.length > 8192 ||
          !req.headers()['content-type']?.startsWith('application/x-www-form-urlencoded')
        )
          throw Error('Blocked form');
        headers.set('content-type', 'application/x-www-form-urlencoded');
        headers.set('origin', origin);
        response = await live.submit(url, headers, data);
        if ([302, 303].includes(response.status)) {
          const target = new URL(response.headers.get('location')!, url);
          if (!valid(target) || !canonicalResearchUrl(target.href)) throw Error('Blocked destination');
          live.redirect = target.href;
          response = new Response('<html></html>', { headers: response.headers });
        }
      } else response = await fetchPage(url, headers, signal);
      if (!response.ok || !response.body) throw Error('Unavailable');
      const reader = response.body.getReader();
      const parts: Buffer[] = [];
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > (live ? 12_000_000 : 2_000_000)) {
          await reader.cancel();
          throw Error('Page budget');
        }
        parts.push(Buffer.from(value));
      }
      const type = response.headers.get('content-type') ?? 'text/plain';
      const output: Record<string, string> = {
        'content-type': type,
        'x-content-type-options': 'nosniff',
        'content-security-policy':
          "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; form-action 'none'; frame-src 'none'; object-src 'none'; worker-src 'none'; base-uri 'none'",
      };
      if (live&&!live.dynamic)
        output['content-security-policy'] =
          "default-src 'none'; style-src 'self' 'unsafe-inline'; form-action 'self'; base-uri 'none'";
      const cookies = response.headers.getSetCookie().filter((v) => !/(?:^|;)\s*domain=/iu.test(v));
      if (cookies[0]) output['set-cookie'] = cookies[0];
      await route.fulfill({ status: response.status, headers: output, body: Buffer.concat(parts) });
    } catch {
      await route.abort().catch(() => undefined);
    }
  });
  return { page, valid };
}

export async function visit(
  context: BrowserContext,
  start: string,
  prompt: string,
  signal: AbortSignal,
  fetchPage: Transport,
) {
  const origin = new URL(start).origin;
  const wanted = tokens(prompt);
  const quoted = prompt.match(/["“«]([\p{L}\p{N} ._-]{1,60})["”»]/u)?.[1]?.trim();
  const { page, valid } = await guardedPage(context, origin, signal, fetchPage);
  const visited = new Set<string>();
  let next: string | undefined = start;
  let best: { score: number; title: string; text: string; url: string } | undefined;
  while (next && visited.size < 4) {
    signal.throwIfAborted();
    const url: string = next;
    visited.add(url);
    const loaded = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 4500 }).catch(() => null);
    if (!loaded?.ok()) break;
    await page.waitForTimeout(300);
    const observed = await observe(page, quoted);
    const actual = canonicalResearchUrl(page.url());
    if (!actual || !valid(new URL(actual))) throw Error('Unexpected navigation');
    if (quoted && observed.text.toLowerCase().includes(quoted.toLowerCase())) {
      best = { ...observed, score: wanted.size, url: actual };
      break;
    }
    const rank = score(wanted, observed.title + ' ' + observed.text);
    if (
      observed.text &&
      (!best || rank > best.score || (rank === best.score && observed.text.length > best.text.length))
    )
      best = { ...observed, score: rank, url: actual };
    next =
      observed.links
        .map((link) => ({
          url: canonicalResearchUrl(link.href),
          score:
            score(wanted, link.label + ' ' + link.href) +
            (/^(?:next|siguiente|weiter|suivant|avanti|다음)$/iu.test(link.label.trim()) ? 0.5 : 0),
        }))
        .filter((x) => x.score > 0 && x.url && !visited.has(x.url) && valid(new URL(x.url)))
        .sort((a, b) => b.score - a.score)[0]?.url ?? undefined;
  }
  if (!best) throw Error('Empty page');
  const windows = best.text.match(/.{1,1700}/gu) ?? [];
  const hit = quoted ? best.text.toLowerCase().indexOf(quoted.toLowerCase()) : -1;
  const offset = Math.max(0, hit - 500);
  const excerpt =
    hit >= 0 ? best.text.slice(offset, offset + 1700) : windows.sort((a, b) => score(wanted, b) - score(wanted, a))[0]!;
  return sourceContent.parse({
    media: 'text/html',
    title: best.title || null,
    excerpt,
    finalUrl: best.url,
    fetchedAt: new Date().toISOString(),
    sha256: createHash('sha256').update(best.text).digest('hex'),
  });
}

export async function navigate(queue: TaskQueue, task: ClaimedTask, raw: string, outer: AbortSignal) {
  const url = canonicalResearchUrl(raw),
    endpoint = process.env.OVERDOT_NAVIGATION_WS;
  if (!url || !navigationAllowed(url) || !endpoint || !/^ws:\/\/127\.0\.0\.1:\d+\/[a-zA-Z0-9_-]+$/u.test(endpoint))
    throw Error('Navigation unavailable');
  const signal = AbortSignal.any([outer, AbortSignal.timeout(24000)]);
  const origin = new URL(url).origin;
  const [{ chromium }, { publicMcpRequest }] = await Promise.all([
    import('playwright-core'),
    import('@overdot/agents/remote-mcp'),
  ]);
  const cipher =
    task.navigation === 'remember'
      ? profileCipher(
          process.env.OVERDOT_NAVIGATION_KEY ?? '',
          JSON.stringify([task.ownerId, task.initiatorId, task.agentId, task.projectId, origin]),
        )
      : undefined;
  const browser = await chromium.connect(endpoint, { timeout: 4000 });
  const abort = () => void browser.close().catch(() => undefined);
  signal.addEventListener('abort', abort, { once: true });
  let profile;
  try {
    signal.throwIfAborted();
    if (cipher) {
      profile = await queue.profiles.lease(task, origin);
      if (!profile) throw Error('Session busy');
    }
    const context = await browser.newContext({
      acceptDownloads: false,
      serviceWorkers: 'block',
      permissions: [],
      storageState: profile?.sealed ? cipher?.open(profile.sealed) : undefined,
    });
    const result = await visit(context, url, task.prompt, signal, (target, headers, stop) =>
      publicMcpRequest(target, headers, { method: 'GET' }, stop, true),
    );
    signal.throwIfAborted();
    if (profile && cipher) {
      const state = await context.storageState();
      state.cookies = state.cookies.filter((c) => c.domain === new URL(origin).hostname);
      state.origins = state.origins.filter((o) => o.origin === origin);
      if (!(await queue.profiles.commit(task, profile.lease, cipher.seal(state)))) throw Error('Access revoked');
    }
    return result;
  } finally {
    signal.removeEventListener('abort', abort);
    await browser.close().catch(() => undefined);
    if (profile) await queue.profiles.release(profile.lease);
  }
}
