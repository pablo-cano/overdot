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
      await fits();
      if (width === 360) await page.locator('.welcome-compact .dot-scene').waitFor();
      else {
        assert.equal(await page.locator('.welcome-pause').count(), 0);
        await page.locator('.welcome-pages button').nth(1).click();
        await page.locator('[data-feature=files]').waitFor();
      }
    }
  }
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
  await page.locator('.archive-desktop-rail .archive-rail-account button').click();
  await page.getByRole('alertdialog').getByRole('button').last().click();
  await page.waitForURL('**/sign-in');
  await page.goto(origin + '/sign-up');
  await register('member@example.test');
  assert.equal(await page.locator('[data-welcome=welcome] a[href="/workspace/admin"]').count(), 0);
  assert.equal((await activate()).status, 403);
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
