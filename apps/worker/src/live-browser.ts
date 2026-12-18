import { createHash } from 'node:crypto';
import { inspectOperation, operationResponse, operationText, operationReference } from './form-operation';
import { setTimeout as delay } from 'node:timers/promises';
import { canonicalResearchUrl, suitableLesson, type LiveFrame } from '@overdot/core';
import { navigationAllowed } from '@overdot/core/config';
import type { Database } from '@overdot/db';
import { liveQueue, profileQueue, type LiveClaim } from '@overdot/db/queue';
import { guardedPage, profileCipher, observe, score, tokens } from './navigation';

export async function fillLogin(
  page: import('playwright-core').Page,
  address: string,
  secret: { username: string; password: string },
) {
  return page.evaluate(
    ({ address, username, password }) => {
      const forms = [...document.forms].filter(
        (f) => f.method.toLowerCase() === 'post' && f.action === address && !f.target,
      );
      if (location.href !== address || forms.length !== 1) return false;
      const form = forms[0]!;
      const fields = [...form.elements].filter(
        (el): el is HTMLInputElement => el instanceof HTMLInputElement && !!el.name && !el.disabled,
      );
      const users = fields.filter((el) => ['email', 'text'].includes(el.type)),
        passwords = fields.filter((el) => el.type === 'password');
      if (users.length !== 1 || passwords.length !== 1) return false;
      users[0]!.value = username;
      passwords[0]!.value = password;
      HTMLFormElement.prototype.submit.call(form);
      return true;
    },
    { address, ...secret },
  );
}
export async function controlBrowser(db: Database, job: LiveClaim, endpoint: string, stop: AbortSignal) {
  const { owner, agent, origin, project, id } = job;
  const q = liveQueue(db);
  if (
    !navigationAllowed(job.address) ||
    new URL(job.address).origin !== origin ||
    !/^ws:\/\/127\.0\.0\.1:\d+\/[a-zA-Z0-9_-]+$/u.test(endpoint)
  )
    throw Error('Unavailable');
  const [{ chromium }, { publicMcpRequest }] = await Promise.all([
    import('playwright-core'),
    import('@overdot/agents/remote-mcp'),
  ]);
  const cipher = profileCipher(
    process.env.OVERDOT_NAVIGATION_KEY ?? '',
    JSON.stringify([owner, null, agent, project, origin]),
  );
  const browser = await chromium.connect(endpoint, { timeout: 4000 });
  const signal = AbortSignal.any([stop, AbortSignal.timeout(600000)]);
  const abort = () => void browser.close().catch(() => undefined);
  signal.addEventListener('abort', abort, { once: true });
  try {
    const profile = await q.lease(id);
    if (!profile || (job.restore && !profile.sealed)) throw Error('Missing profile');
    const context = await browser.newContext({
      viewport: { width: 960, height: 600 },
      acceptDownloads: false,
      serviceWorkers: 'block',
      permissions: [],
      javaScriptEnabled: !!job.dynamic,
      storageState: job.restore && profile.sealed ? cipher.open(profile.sealed) : undefined,
    });
    context.setDefaultTimeout(4000);
    const addresses = (process.env.OVERDOT_ACTION_URLS ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(
        (s) =>
          s.startsWith(origin + '/') &&
          canonicalResearchUrl(s) === s &&
          !/[?#]/u.test(s) &&
          !process.env.OVERDOT_LOGIN_URLS?.split(',').includes(s),
      );
    const frame: LiveFrame = {
      operations: !!addresses.length,
      mode: 'manual',
      image: '',
      dynamic: !!job.dynamic,
      path: '',
      steps: [],
      status: job.restore ? 'restored' : 'ready',
    };
    const live = {
      dynamic: !!job.dynamic,
      login: () => !job.dynamic && frame.mode === 'login',
      redirect: '',
      submit: async (url: URL, headers: Headers, body: string) => {
        if (!(await q.next(id))) throw Error('Expired');
        return publicMcpRequest(
          url,
          headers,
          { method: 'POST', body },
          AbortSignal.any([signal, AbortSignal.timeout(6000)]),
          'login',
        );
      },
    };
    const { page, valid } = await guardedPage(
      context,
      origin,
      signal,
      (url, headers) =>
        publicMcpRequest(url, headers, {}, AbortSignal.any([signal, AbortSignal.timeout(6000)]), true),
      live,
    );
    const pending = new Set<import('playwright-core').Request>();
    page.on('request', (req) => {
      if (req.isNavigationRequest()) pending.add(req);
    });
    page.on('requestfinished', (req) => pending.delete(req));
    page.on('requestfailed', (req) => pending.delete(req));
    const go = async (url: string) => {
      if (
        !valid(new URL(url)) ||
        !canonicalResearchUrl(url) ||
        !(await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 6500 }))?.ok()
      )
        throw Error('Blocked');
    };
    const publish = async (seq: number) => {
      if (!valid(new URL(page.url()))) throw Error('Unavailable');
      frame.path = new URL(page.url()).pathname;
      frame.vault =
        live.login() && process.env.OVERDOT_LOGIN_URLS?.split(',').includes(page.url())
          ? !!(await q.vault(id, page.url()))
          : undefined;
      frame.image = (
        await page.screenshot({
          type: 'jpeg',
          quality: 65,
          mask: [page.locator('input:not([type=submit]),textarea,[contenteditable]')],
          maskColor: '#64748b',
          timeout: 3000,
        })
      ).toString('base64');
      await q.publish(id, seq, frame);
    };
    await go(job.address);
    await publish(0);
    let pendingCheck: { id: string; expected: string; url: string; ref?: string } | undefined;
    const verify = async () => {
      if (!pendingCheck || !frame.receipt || !(await q.next(id))) throw Error('Expired');
      const { id: receipt, expected, url, ref } = pendingCheck;
      const target = new URL(url);
      if (!valid(target) || target.origin !== origin || !canonicalResearchUrl(url)) throw Error('Blocked');
      const headers = new Headers({
        accept: 'application/json, text/plain, text/html',
        'cache-control': 'no-cache',
      });
      const cookies = await context.cookies(url);
      if (cookies.length) headers.set('cookie', cookies.map((c) => c.name + '=' + c.value).join('; '));
      const response = await publicMcpRequest(
        target,
        headers,
        { method: 'GET' },
        AbortSignal.any([signal, AbortSignal.timeout(7000)]),
        true,
      );
      const text = await operationText(response);
      if (text.toLowerCase().includes(expected.toLowerCase()) && (!ref || operationReference(text) === ref)) {
        await q.verifyOperation(receipt);
        frame.receipt.state = 'verified';
        pendingCheck = undefined;
      }
    };
    const approvalDigest = (digest: string, expected: string, path?: string) =>
      createHash('sha256')
        .update(JSON.stringify([digest, expected, path]))
        .digest('hex');
    let goal = '',
      last = Date.now();
    const visited = new Set<string>();
    const commands = new Set<string>();
    while (!signal.aborted) {
      await delay(350, undefined, { signal });
      const next = await q.next(id);
      if (!next) break;
      const { seq, input } = next;
      if (!input && Date.now() - last < (frame.mode === 'auto' ? 1800 : 2200)) continue;
      try {
        if (input) {
          frame.status = 'ready';
          if (frame.mode === 'auto') frame.mode = 'manual';
          let step: LiveFrame['steps'][number] | undefined;
          const review = frame.preview;
          delete frame.preview;
          if (input.type === 'preview') {
            if (frame.mode !== 'manual' || !addresses.length) throw Error('Unavailable');
            pendingCheck = undefined;
            delete frame.receipt;
            const { target, digest, entries, index } = await inspectOperation(
              page,
              addresses,
              input.values,
              input.index,
            );
            if (!valid(new URL(target))) throw Error('Blocked');
            frame.preview = {
              target,
              digest: approvalDigest(digest, input.expected, input.verifyPath),
              verifyPath: input.verifyPath,
              entries,
              index,
              expires: Date.now() + 60000,
              expected: input.expected,
            };
          } else if (input.type === 'approve') {
            if (
              !review ||
              frame.mode !== 'manual' ||
              review.expires < Date.now() ||
              input.digest !== review.digest
            )
              throw Error('Expired');
            const op = await inspectOperation(page, addresses, {}, review.index);
            if (
              approvalDigest(op.digest, review.expected, review.verifyPath) !== input.digest ||
              op.target !== review.target ||
              !valid(new URL(op.target))
            )
              throw Error('Changed');
            const receipt = await q.authorizeOperation(id, owner, seq, op.target, input.digest);
            if (!receipt) throw Error('Expired');
            frame.receipt = { target: op.target, state: 'uncertain', status: 0 };
            const headers = new Headers({
              'content-type': 'application/x-www-form-urlencoded',
              origin,
              accept: 'application/json, text/plain, text/html',
            });
            const cookies = await context.cookies(op.target);
            if (cookies.length) headers.set('cookie', cookies.map((c) => c.name + '=' + c.value).join('; '));
            const response = await publicMcpRequest(
              new URL(op.target),
              headers,
              { method: 'POST', body: op.body },
              AbortSignal.any([signal, AbortSignal.timeout(7000)]),
            );
            frame.receipt.status = response.status;
            pendingCheck = undefined;
            if (review.verifyPath) {
              const data = await operationText(response);
              const ref = review.verifyPath.includes('{id}') ? operationReference(data) : undefined;
              if (!response.ok || (!ref && review.verifyPath.includes('{id}'))) throw Error('Unconfirmed');
              const url = origin + review.verifyPath.replace('{id}', ref ?? '');
              frame.receipt.check = url;
              frame.receipt.ref = ref;
              pendingCheck = { id: receipt, expected: review.expected, url, ref };
              await verify();
            } else if (await operationResponse(response, review.expected)) {
              await q.verifyOperation(receipt);
              frame.receipt.state = 'verified';
            }
          } else if (input.type === 'recheck') {
            await verify();
          } else if (input.type === 'login' || input.type === 'manual' || input.type === 'record') {
            if (
              input.type === 'login' &&
              (job.dynamic ||
                !process.env.OVERDOT_LOGIN_URLS?.split(',').some((v) => v.startsWith(origin + '/')))
            )
              throw Error('No login');
            if (input.type === 'record') frame.steps = [];
            frame.mode = input.type;
          } else if (input.type === 'stop' || input.type === 'pause') frame.mode = 'manual';
          else if (input.type === 'auto') {
            visited.clear();
            commands.clear();
            goal = input.goal;
            frame.mode = 'auto';
          } else if (input.type === 'save') {
            const state = await context.storageState();
            state.cookies = state.cookies.filter((c) => c.domain === new URL(origin).hostname);
            state.origins = state.origins.filter((o) => o.origin === origin);
            if (!(await q.save(id, cipher.seal(state)))) throw Error('Revoked');
            frame.status = 'saved';
            frame.mode = 'manual';
          } else if (input.type === 'storeLogin' || input.type === 'useLogin' || input.type === 'forgetLogin') {
            const address = page.url();
            if (!live.login() || !process.env.OVERDOT_LOGIN_URLS?.split(',').includes(address))
              throw Error('Login required');
            const vault = profileCipher<{ username: string; password: string }>(
              process.env.OVERDOT_NAVIGATION_KEY ?? '',
              JSON.stringify(['vault', owner, agent, project, address]),
            );
            if (input.type === 'storeLogin')
              await q.vault(id, address, vault.seal({ username: input.username, password: input.password }));
            else if (input.type === 'forgetLogin') await q.vault(id, address, null);
            else {
              const sealed = await q.vault(id, address);
              if (!sealed) throw Error('Missing credential');
              const secret = vault.open(sealed);
              const ok = await fillLogin(page, address, secret);
              if (!ok) throw Error('Unsupported form');
            }
          } else if (input.type === 'click') {
            if (frame.mode === 'record') {
              const label = await page.evaluate(
                ({ x, y }) =>
                  document.elementFromPoint(x, y)?.closest('a,button')?.textContent?.trim().slice(0, 60) ?? '',
                input,
              );
              step =
                label && suitableLesson(label) && /^[\p{L}\p{M} ._-]+$/u.test(label)
                  ? { action: 'link', label }
                  : { action: 'click', label: '' };
            }
            await page.mouse.click(input.x, input.y);
          } else if (input.type === 'insert') {
            const field = await page.evaluate(() => {
              const el = document.activeElement;
              if (
                el instanceof HTMLInputElement &&
                (el.type === 'password' || el.autocomplete === 'one-time-code')
              )
                return 'password';
              if (
                el instanceof HTMLTextAreaElement ||
                (el instanceof HTMLInputElement && ['text', 'email', 'search'].includes(el.type))
              )
                return 'text';
              return null;
            });
            if (!field || (field === 'password') !== input.password || (input.password && !live.login()))
              throw Error('Select field');
            await page.keyboard.insertText(input.text);
            step = { action: 'text', label: '' };
          } else if (input.type === 'key') {
            await page.keyboard.press(input.key);
            if (input.key !== 'Backspace')
              step = {
                action: input.key === 'Enter' ? 'enter' : input.key === 'Tab' ? 'tab' : 'scroll',
                label: input.key === 'PageUp' ? '↑' : '↓',
              };
          }
          if (step && frame.mode === 'record' && frame.steps.length < 25) frame.steps.push(step);
          await delay(300);
          const deadline = Date.now() + 7000;
          while (pending.size && Date.now() < deadline && !signal.aborted) await delay(60);
          if (pending.size) throw Error('Timed out');
          await page.waitForLoadState('domcontentloaded', { timeout: 5000 });
          if (live.redirect) {
            const target = live.redirect;
            live.redirect = '';
            frame.mode = 'manual';
            await go(target);
          }
        } else if (frame.mode === 'auto') {
          const wanted = tokens(goal);
          const phrase = goal.match(/["“«](.{1,60})["”»]/u)?.[1];
          const { links, text } = await observe(
            page,
            job.dynamic && !visited.has(page.url()) ? phrase : undefined,
          );
          visited.add(page.url());
          const quote = goal.match(/["“«](.{1,60})["”»]/u)?.[1];
          const link = links
            .map((l) => ({ url: canonicalResearchUrl(l.href), rank: score(wanted, l.label + ' ' + l.href) }))
            .filter((l) => l.rank > 0 && l.url && valid(new URL(l.url)) && !visited.has(l.url))
            .sort((a, b) => b.rank - a.rank)[0];
          if (
            job.dynamic &&
            commands.size < 8 &&
            (!quote || !text.toLowerCase().includes(quote.toLowerCase()))
          ) {
            const controls = page.locator(
              'button:visible,[role=tab]:visible,[role=button]:visible,summary:visible',
            );
            const candidates = await controls.evaluateAll((nodes) =>
              nodes.slice(0, 100).map((el, i) => ({
                i,
                label: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 80),
                inactive: !!el.closest(
                  'form,a,[disabled],[aria-disabled=true],[aria-expanded=true],[aria-selected=true]',
                ),
              })),
            );
            const choice = candidates
              .filter(
                (c) =>
                  !c.inactive &&
                  /^(?:next|more|load more|show more|details|filters?|search|siguiente|más|ver más|cargar más|detalles|filtros?|buscar|suivant|weiter|avanti|다음)$/.test(
                    c.label.toLowerCase(),
                  ) &&
                  !commands.has(page.url() + ':' + c.label),
              )
              .map((c) => ({ ...c, rank: score(wanted, c.label) }))
              .filter((c) => c.rank > 0 || (!link && !!phrase && /more|más|next|siguiente/iu.test(c.label)))
              .sort((a, b) => b.rank - a.rank)[0];
            if (choice) {
              commands.add(page.url() + ':' + choice.label);
              await controls.nth(choice.i).click({ timeout: 1500 });
              await delay(550);
              await publish(seq);
              last = Date.now();
              continue;
            }
          }
          if (!link?.url || visited.size >= 4 || (quote && text.toLowerCase().includes(quote.toLowerCase()))) {
            frame.mode = 'manual';
            frame.status = 'finished';
          } else await go(link.url);
        }
      } catch {
        frame.status = 'blocked';
        frame.mode = 'manual';
      }
      await publish(seq);
      last = Date.now();
    }
  } finally {
    signal.removeEventListener('abort', abort);
    await browser.close().catch(() => undefined);
    await profileQueue(db).release(id);
  }
}

export async function liveWorker(db: Database, signal: AbortSignal) {
  const endpoint = process.env.OVERDOT_NAVIGATION_WS;
  if (!process.env.OVERDOT_CONTROL_KEY || !endpoint || !navigationAllowed()) return;
  const queue = liveQueue(db);
  const running = new Set<Promise<void>>();
  while (!signal.aborted) {
    try {
      const job = running.size < 2 ? await queue.claim() : null;
      if (job) {
        const work = controlBrowser(db, job, endpoint, signal)
          .catch(async () => {
            await queue
              .publish(job.id, 0, { status: 'failed', image: '', mode: 'manual', path: '', steps: [] })
              .catch(() => undefined);
            await delay(3500);
          })
          .finally(async () => {
            running.delete(work);
            await queue.finish(job.id);
          })
          .catch(() => undefined);
        running.add(work);
      }
    } catch {
      console.warn(JSON.stringify({ event: 'browser_unavailable' }));
    }
    await delay(1000, undefined, { signal }).catch(() => undefined);
  }
  await Promise.all(running);
}
