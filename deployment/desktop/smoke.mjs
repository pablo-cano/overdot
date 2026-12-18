import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { cp, mkdtemp, readFile, rename, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { _electron as electron } from 'playwright-core';

process.umask(0o077);
const executablePath = resolve(process.argv[2]);
const home = await mkdtemp('/tmp/overdot-e2e-');
const profile = join(home, 'Datos Ñ/overdot-community-desktop/personal');
const pid = join(profile, 'store/postgres/postmaster.pid');
const env = { ...process.env, HOME: home, XDG_DATA_HOME: join(home, 'Datos Ñ'),
  XDG_CONFIG_HOME: join(home, 'config'), XDG_CACHE_HOME: join(home, 'cache') };
const args = [...(process.env.EXPECT_KEYRING === '0' ? ['--password-store=basic'] : []), '--lang=es', '--ozone-platform=x11', '--disable-gpu'];
const password = randomBytes(22).toString('hex');
const email = 'owner@example.test';
let app, page;

async function start() {
  app = await electron.launch({ executablePath, env, args, chromiumSandbox: true, timeout: 45000 });
  page = await app.firstWindow({ timeout: 30000 });
  page.setDefaultTimeout(18000);
  await page.waitForURL(/^http:\/\/127\.0\.0\.1:\d+\/(sign-up|sign-in|workspace)$/, { timeout: 60000 });
  await page.locator('h1').first().waitFor();
  assert.equal(await page.evaluate(() => typeof window.require), 'undefined');
  assert.equal(await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences().sandbox), true);
  assert.equal((await fetch(new URL('/api/health', page.url()))).status, 403);
  assert.equal((await fetch(new URL('/api/auth/sign-up/email', page.url()), { method: 'POST' })).status, 403);
  assert.ok(existsSync(pid));
}

async function stop() {
  const instance = app;
  if (!instance) return;
  app = undefined;
  const processHandle = instance.process();
  await instance.close({ timeout: 45000 });
  assert.equal(existsSync(pid), false);
  assert.equal(processHandle.exitCode, 0);
}

async function api(path, status, data, text) {
  const result = await page.evaluate(async ({ path, data, text }) => {
    const response = await fetch(path, !data && !text ? {} : {
      method: 'POST', headers: { 'Content-Type': text ? 'application/octet-stream' : 'application/json' },
      body: text || JSON.stringify(data),
    });
    if (!response.ok) return { status: response.status };
    return {
      status: response.status,
      body: response.headers.get('content-type')?.includes('json') ?
        await response.json() : Array.from(new Uint8Array(await response.arrayBuffer())),
    };
  }, { path, data, text });
  assert.equal(result.status, status, path + ' returned ' + result.status);
  return result.body;
}

async function signIn(value) {
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(value);
  await page.locator('form button[type=submit]').click();
  await page.waitForURL('**/workspace');
}

try {
  await start();
  assert.equal(new URL(page.url()).pathname, '/sign-up');
  const origin = new URL(page.url()).origin;
  if (process.env.PREVIEW_FILE) await page.screenshot({path: process.env.PREVIEW_FILE});
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(730, 640));
  await page.waitForFunction(() => window.innerWidth < 768);
  await page.locator('#name').focus();
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'email');
  for (const theme of ['dark', 'light']) {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  }
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1240, 830));
  await page.waitForFunction(() => window.innerWidth >= 1200);
  const second = await promisify(execFile)(executablePath, args, { env, timeout: 12000 });
  assert.equal(second.stdout.includes('error'), false);
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 1);
  console.log('Private origin, sandbox and single instance passed');
  const remember = await page.locator('[name=remember]').count() === 1;
  if (process.env.EXPECT_KEYRING) assert.equal(remember, process.env.EXPECT_KEYRING === '1');
  for (const [field, value] of Object.entries({ name: 'Local owner', email, password, confirm: password })) {
    await page.locator('#' + field).fill(value);
  }
  if (remember) await page.locator('[name=remember]').check();
  await page.locator('form button[type=submit]').click();
  const code = await page.locator('output').innerText();
  assert.ok(code.length >= 40);
  await page.locator('section button').last().click();
  await page.waitForURL('**/workspace');
  await api('/api/admin/models', 200);
  const extra = { name: 'Other', email: 'other@example.test', password };
  await api('/api/desktop/owner', 403, extra);
  await api('/api/auth/sign-up/email', 400, extra);
  await api('/api/setup', 404, { token: '0'.repeat(64) });
  console.log('Owner, recovery and closed registration passed');
  const agent = await api('/api/agents', 201, { name: 'Review', instructions: '', provider: 'deterministic' });
  const project = await api('/api/projects', 201, { name: 'Desktop', objective: 'Check the desktop' });
  const text = 'A synthetic attachment for desktop.';
  const txt = await api('/api/files?filename=Evidence.txt&projectId=' + project.id, 201, undefined, text);
  const body = { agentId: agent.id, project: { projectId: project.id, includeKnowledge: false }, attachmentIds: [txt.id] };
  const chat = await api('/api/conversations', 201, { ...body, prompt: 'Count the words in this sentence.' });
  const job = { ...body, requestId: randomUUID(), objective: 'Create a test report', documentFormat: 'pdf' };
  const task = await api('/api/tasks', 202, job);
  assert.equal((await api('/api/tasks', 202, job)).id, task.id);
  for (let i = 0; i < 100; i++) {
    await delay(350);
    if ((await api('/api/tasks/' + task.id, 200)).state === 'completed' &&
        (await api('/api/conversations/' + chat.id, 200)).turns[0].state === 'completed') break;
  }
  assert.equal((await api('/api/conversations/' + chat.id, 200)).turns[0].wordCount, 6);
  const [pdf] = await api('/api/files?taskId=' + task.id, 200);
  assert.equal(pdf.format, 'pdf');
  async function checkFiles() {
    assert.equal(Buffer.from(await api('/api/files/' + txt.id, 200)).toString(), text);
    const bytes = Buffer.from(await api('/api/files/' + pdf.id, 200));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), pdf.sha256);
  }
  await checkFiles();
  const saved = join(home, 'report.pdf');
  await app.evaluate(({ BrowserWindow }, path) => {
    BrowserWindow.getAllWindows()[0].webContents.session.once('will-download', (_event, item) => item.setSavePath(path));
  }, saved);
  await page.evaluate(id => {
    const link = document.createElement('a');
    link.href = '/api/files/' + id;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }, pdf.id);
  for (let attempt = 0; attempt < 80 && !existsSync(saved); attempt++) await delay(100);
  assert.equal(createHash('sha256').update(await readFile(saved)).digest('hex'), pdf.sha256);
  console.log('Chat, task deduplication, attachment, PDF and native download passed');
  await stop();
  if (!remember) {
    const backup = join(home, 'cold-copy');
    await rename(join(profile, 'store'), backup);
    await cp(backup, join(profile, 'store'), { recursive: true, errorOnExist: true, force: false });
  }
  await start();
  assert.equal(new URL(page.url()).origin, origin);
  assert.equal(new URL(page.url()).pathname, remember ? '/workspace' : '/sign-in');
  if (!remember) await signIn(password);
  await checkFiles();
  console.log('Restart and preserved files passed. Persistent session enabled', remember);
  const reset = { email, code, password: randomBytes(22).toString('hex') };
  if (remember) await api('/api/recovery', 200, reset);
  else {
    await api('/api/auth/sign-out', 200, {});
    await page.goto(origin + '/sign-in');
    await page.locator('a[href="/forgot-password"]').click();
    await page.waitForURL('**/forgot-password');
    await page.locator('main details summary').click();
    assert.equal(await page.locator('main details a').count(), 0);
    for (const [field, value] of Object.entries({ ...reset, confirm: reset.password })) {
      await page.locator('#' + field).fill(value);
    }
    await page.locator('form button[type=submit]').click();
    await page.locator('main [role=status]').waitFor();
    console.log('Cold store restore and interactive password recovery passed');
  }
  await api('/api/recovery', 400, reset);
  await api('/api/tasks', 401);
  await page.goto(origin + '/sign-in');
  await signIn(reset.password);
  await checkFiles();
  console.log('Password recovery, one-time code and session invalidation passed');
  await stop();
  if (remember) {
    let foreignConnection = false;
    const occupied = createServer(connection => {
      foreignConnection = true;
      connection.destroy();
    });
    await new Promise((ok, fail) => occupied.once('error', fail).listen(Number(new URL(origin).port), '127.0.0.1', ok));
    try {
      await start();
      assert.notEqual(new URL(page.url()).origin, origin);
      assert.equal(new URL(page.url()).pathname, '/sign-in');
      await signIn(reset.password);
      await checkFiles();
      await stop();
      assert.equal(foreignConnection, false);
      console.log('Port conflict and fresh authentication passed');
    } finally { occupied.close(); }
  }
  console.log('Desktop checks passed');
} finally {
  await stop();
  if (!existsSync(pid)) await rm(home, { recursive: true, force: true });
}
