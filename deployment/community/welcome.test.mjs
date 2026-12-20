import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { connectDatabase } from '@overdot/db';
import { modelControl } from '@overdot/db/workspace';
import { version } from '../desktop/version.mjs';
import { localDatabase } from '../desktop/database.mjs';

process.umask(0o077);
const root = await mkdtemp('/tmp/overdot-welcome-');
const db = localDatabase(resolve(process.argv[2]), root, root);
const token = randomBytes(32).toString('hex');
let app, browser, pool;
try {
  const net = createServer();
  net.listen(0, '127.0.0.1');
  await once(net, 'listening');
  const port = net.address().port;
  const origin = 'http://127.0.0.1:' + port;
  net.close();
  const env = {
    PATH: process.env.PATH, HOME: root, NODE_ENV: 'production', OVERDOT_DEPLOYMENT: 'community',
    OVERDOT_SETUP_TOKEN_FILE: join(root, 'setup-token'), OVERDOT_APP_URL: origin,
    OVERDOT_AUTH_SECRET: randomBytes(32).toString('hex'), ...await db.open(),
  };
  await writeFile(env.OVERDOT_SETUP_TOKEN_FILE, token, { mode: 0o600 });
  execFileSync(process.execPath, ['--import', 'tsx', 'packages/db/src/migrate-cli.ts'], { env });
  pool = connectDatabase(env.OVERDOT_DATABASE_URL);
  const control = modelControl(pool.db);
  app = spawn(process.execPath, ['apps/web/node_modules/next/dist/bin/next', 'start', 'apps/web', '-H', '127.0.0.1', '-p', String(port)],
    { env, stdio: 'inherit' });
  for (let i = 0; i < 50; i++) {
    if (await fetch(origin + '/api/health').then(res => res.ok, () => false)) break;
    await delay(350);
  }
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, chromiumSandbox: true });
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  const fits = async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  for (const locale of ['de', 'fr', 'it', 'ko', 'es', 'en']) {
    await page.context().addCookies([{ url: origin, name: 'overdot_locale', value: locale }]);
    for (const [width, colorScheme] of [[360, 'dark'], [1170, 'light']]) {
      await page.setViewportSize({ width, height: 800 });
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await page.goto(origin + '/sign-in');
      await page.locator('#email').waitFor();
      assert.equal(await page.locator('html').getAttribute('lang'), locale);
      const install = page.locator('button[aria-haspopup=dialog]').filter({ has: page.locator('svg.lucide-download') });
      await install.click();
      const dialog = page.getByRole('dialog');
      await dialog.getByText(origin, { exact: true }).waitFor();
      assert.equal(await dialog.getByRole('img').count(), 0);
      await fits();
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
      await fits();
      if (width === 360) await page.locator('.welcome-compact .dot-scene').waitFor();
      else {
        assert.equal(await page.locator('.welcome-pause').count(), 0);
        await page.locator('.welcome-pages button').nth(1).click();
        await page.locator('[data-feature=files]').waitFor();
      }
    }
  }
  await page.goto(origin);
  const install = page.getByRole('button', { name: 'Install Overdot' });
  await install.waitFor();
  await page.evaluate(() => {
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: async () => { document.body.dataset.prompted = 'yes'; },
      userChoice: Promise.resolve({ outcome: 'dismissed' }),
    });
    if (window.dispatchEvent(event)) throw Error('Unhandled install event');
  });
  await install.click();
  await page.getByRole('button', { name: 'Install on this device' }).click();
  assert.equal(await page.locator('body').getAttribute('data-prompted'), 'yes');
  await page.getByRole('dialog').getByText(/Chrome or Edge/u).waitFor();
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await install.waitFor({ state: 'hidden' });
  const cachePaths = await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    return (await Promise.all((await caches.keys()).map(async key =>
      (await (await caches.open(key)).keys()).map(request => request.url)))).flat();
  });
  assert.deepEqual(cachePaths, [origin + '/offline']);
  console.log('Home and sign-in installation, dismissal, installed state and public-only offline cache passed');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(origin + '/sign-up');
  await page.locator('.welcome-pause').waitFor();
  await page.locator('[data-feature=files]').waitFor();
  await page.locator('.welcome-pause').click();
  console.log('Six locales, two themes, responsive sign-in and timed carousel passed');
  const register = async email => {
    await page.locator('#name').fill('Test Owner');
    await page.locator('#email').fill(email);
    await page.locator('#password').fill(randomBytes(20).toString('hex'));
    await page.locator('form button[type=submit]').click();
    await page.waitForURL('**/workspace');
    await page.locator('[data-welcome=welcome]').waitFor();
  };
  await register('test@example.test');
  const post = (path, data) => page.evaluate(async ({ path, data }) => {
    const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    return { status: res.status, data: await res.json() };
  }, { path, data });
  const activate = () => post('/api/admin/models/free', { enable: true });
  assert.equal((await activate()).status, 403);
  assert.equal((await post('/api/updates', {})).status, 403);
  assert.equal((await post('/api/setup', { token })).status, 201);
  await page.reload();
  const button = step => page.locator('[data-welcome=' + step + '] button').first();
  await button('welcome').click();
  await button('key').click();
  const refresh = async (state, ids) => {
    await button('check').click();
    let pending;
    for (let i = 0; i < 30 && !pending; i++) {
      await delay(100);
      pending = await control.pendingRefresh('openrouter');
    }
    assert.ok(pending);
    await control.publishRefresh(pending, state, state === 'ready', ids, 'openrouter');
  };
  await refresh('noCredential', []);
  await page.locator('[data-welcome=check] [role=alert]').waitFor();
  assert.equal((await activate()).status, 409);
  await refresh('ready', ['free']);
  await button('ready').click();
  await page.waitForURL('**/workspace?agent=*');
  const id = new URL(page.url()).searchParams.get('agent');
  assert.ok(id);
  assert.equal((await activate()).data.id, id);
  const summary = await control.overview('openrouter');
  assert.equal(summary.grants.length, 1);
  assert.equal(summary.grants[0].modelId, 'openrouter:free');
  await page.goto(origin + '/workspace');
  assert.equal(await page.locator('[data-welcome=reopen]').count(), 0);
  assert.equal((await post('/api/updates', { url: 'https://example.invalid' })).status, 400);
  const about = '/workspace/settings?section=about';
  const panel = page.locator('[data-slot=settings-section-panel]');
  let checks = 0;
  await page.route('**/api/updates', route => {
    checks++;
    if (checks === 1) return route.fulfill({ status: 503, json: {} });
    return route.fulfill({ json: { version: checks === 2 ? version : '999.0.0', preview: true, downloads: ['windows'] } });
  });
  await page.goto(origin + '/workspace/settings');
  await install.waitFor();
  const home = { name: 'Example team', headline: 'Welcome', message: '', notice: '', help: '', design: 'orbit' };
  const response = await post('/api/admin/home', { revision: 0, content: {
    ...home, translations: { es: { ...home, name: 'Equipo de ejemplo' } },
  } });
  assert.equal(response.status, 200);
  const manifest = await fetch(origin + '/manifest.webmanifest?lang=es');
  assert.match(manifest.headers.get('content-type'), /application\/manifest\+json/u);
  const data = await manifest.json();
  assert.equal(data.name, 'Overdot · Equipo de ejemplo');
  assert.equal(data.id, '/');
  assert.equal(data.start_url, '/workspace');
  assert.equal(data.display, 'standalone');
  assert.equal((await (await fetch(origin + '/manifest.webmanifest')).json()).name, 'Overdot · Example team');
  await page.locator('[data-slot=settings-section-navigation] a[href="' + about + '"]').click();
  await panel.getByText('Running version ' + version).waitFor();
  assert.equal(checks, 0);
  const check = panel.getByRole('button', { name: 'Check for updates' });
  await check.click();
  await panel.getByText(/Could not check for updates/u).waitFor();
  await check.click();
  await panel.getByText('No newer version is available.').waitFor();
  await check.click();
  await panel.getByText('Version 999.0.0 available').waitFor();
  await panel.getByText('Pre-release', { exact: true }).waitFor();
  assert.equal(await panel.locator('a[data-support]').getAttribute('href'), 'https://github.com/pablo-cano/overdot/releases/tag/v999.0.0');
  await panel.getByRole('checkbox').click();
  await page.reload();
  await panel.locator('[role=checkbox][aria-checked=true]').waitFor();
  await page.locator('.archive-desktop-rail a[href="' + about + '"]').waitFor();
  assert.equal(checks, 3);
  await panel.getByRole('checkbox').click();
  await page.unroute('**/api/updates');
  console.log('Operator-only checks, retry, version comparison, preview notice and daily preference passed');
  await page.locator('.archive-desktop-rail .archive-rail-account button').click();
  await page.getByRole('alertdialog').getByRole('button').last().click();
  await page.waitForURL('**/sign-in');
  await page.goto(origin + '/sign-up');
  await register('member@example.test');
  assert.equal(await page.locator('[data-welcome=welcome] a[href="/workspace/admin"]').count(), 0);
  assert.equal((await activate()).status, 403);
  assert.equal((await post('/api/updates', {})).status, 403);
  await page.goto(origin + about);
  await panel.getByText('Your server operator manages updates.').waitFor();
  assert.equal(await panel.getByRole('checkbox').count(), 0);
  assert.deepEqual(errors, []);
  console.log('Operator and member permissions, simulated worker refresh, retry, agent reuse and sign-out passed');
} finally {
  await browser?.close();
  if (app && app.exitCode === null) {
    app.kill();
    await once(app, 'exit');
  }
  await pool?.close();
  await db.stop();
  await rm(root, { recursive: true, force: true });
}
