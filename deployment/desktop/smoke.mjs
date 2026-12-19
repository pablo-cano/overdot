import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { cp, mkdtemp, readFile, realpath, rename, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { _electron as electron } from 'playwright-core';

process.umask(0o077);
const executablePath = resolve(process.argv[2]);
const windows = process.platform === 'win32';
const home = await mkdtemp(join(await realpath(tmpdir()), 'overdot-e2e-'));
const profile = join(home, 'Datos Ñ/overdot-community-desktop/personal');
const pid = join(profile, 'store/postgres/postmaster.pid');
const env = { ...process.env, HOME: home, XDG_DATA_HOME: join(home, 'Datos Ñ'),
  ...(windows ? { LOCALAPPDATA: join(home, 'Datos Ñ') } : {}), XDG_CONFIG_HOME: join(home, 'config'), XDG_CACHE_HOME: join(home, 'cache') };
const args = [...(process.env.EXPECT_KEYRING === '0' ? ['--password-store=basic'] : []), '--lang=es', ...(windows ? [] : ['--ozone-platform=x11']), '--disable-gpu'];
const password = randomBytes(22).toString('hex');
const email = 'owner@example.test';
let app, page;

async function start() {
  console.log('Launching the packaged application');
  app = await electron.launch({ executablePath, env, args, chromiumSandbox: true, timeout: 45000 });
  app.context().setDefaultTimeout(30000);
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({ response: 0 });
  });
  page = await app.firstWindow({ timeout: 30000 });
  await page.waitForURL(/^(file:|data:|http:)/u);
  if (page.url().startsWith('file:')) {
    await page.locator('#proceed').waitFor();
    assert.equal(await page.locator('select:visible, #dsn, #ca').count(), 0);
    assert.equal(await page.locator('[data-slot=brand-mark]').count(), 1);
    if (windows) assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isMaximized()), true);
    console.log('Selecting the local workspace');
    [page] = await Promise.all([app.waitForEvent('window', { timeout: 35000 }), page.locator('#proceed').click()]);
  }
  console.log('Waiting for the local services');
  const splashSizes = [];
  page.on('domcontentloaded', async () => {
    if (!page.url().startsWith('data:')) return;
    const size = await page.waitForFunction(() => {
      const step = document.querySelector('.splash li.now');
      if (!step || getComputedStyle(document.body, '::before').height !== '42px') return false;
      const { scrollHeight, scrollWidth, clientHeight, clientWidth } = document.documentElement;
      return { step: step.textContent, scrollHeight, scrollWidth, clientHeight, clientWidth };
    }, null, { timeout: 1500 }).then(handle => handle.jsonValue()).catch(() => null);
    if (size) {
      splashSizes.push(size);
      console.log('Starting', size.step, size.clientWidth, size.clientHeight);
    }
  });
  await page.waitForURL(/^http:\/\/127\.0\.0\.1:\d+\/(sign-up|sign-in|workspace)$/, { timeout: windows ? 120000 : 60000 });
  assert.ok(splashSizes.length, 'Expected a decorated startup screen');
  for (const size of splashSizes) {
    assert.equal(size.scrollHeight, size.clientHeight, size.step);
    assert.equal(size.scrollWidth, size.clientWidth, size.step);
  }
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
  console.log('Checking clean shutdown');
  const watchdog = setTimeout(() => {
    console.error('Application did not close in time');
    processHandle.kill();
  }, 45000);
  try { await instance.close(); } finally { clearTimeout(watchdog); }
  assert.equal(existsSync(pid), false);
  assert.equal(processHandle.exitCode, 0);
}

const archive = join(home, 'test.overdot');
const backupPassword = randomBytes(28).toString('hex');

async function tools(index) {
  await app.evaluate(({ dialog }, path) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: path });
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] });
    dialog.showMessageBox = async () => ({ response: 0 });
  }, archive);
  const tool = app.waitForEvent('window', { timeout: 12000 });
  await app.evaluate(({ BrowserWindow }, keyCode) => {
    const view = BrowserWindow.getAllWindows()[0].webContents;
    for (const type of ['keyDown', 'keyUp']) view.sendInputEvent({ type, keyCode, modifiers: ['control', 'shift'] });
  }, ['K', 'B', 'R'][index]);
  const modal = await tool;
  await modal.locator('#pass').waitFor();
  return modal;
}

async function archiveAction(index) {
  const modal = await tools(index);
  await modal.locator('#pass').fill(backupPassword);
  if (index === 1) await modal.locator('#repeat').fill(backupPassword);
  const handle = app.process();
  const closed = app.waitForEvent('close', { timeout: 45000 });
  await modal.locator('#submit').click();
  await closed;
  app = undefined;
  assert.equal(handle.exitCode, 0);
  assert.equal(existsSync(pid), false);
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
  console.log('Checking window sizes and keyboard navigation');
  const maximized = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isMaximized());
  if (windows) assert.equal(maximized, true);
  if (maximized) {
    await app.evaluate(({ BrowserWindow }) => new Promise(resolve => {
      const window = BrowserWindow.getAllWindows()[0];
      window.once('unmaximize', () => resolve(true));
      window.unmaximize();
    }));
  }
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
  await page.waitForLoadState('networkidle');
  const remember = await page.locator('[name=remember]').count() === 1;
  if (process.env.EXPECT_KEYRING) assert.equal(remember, process.env.EXPECT_KEYRING === '1');
  for (const [field, value] of Object.entries({ name: 'Local owner', email, password, confirm: password })) {
    await page.locator('#' + field).fill(value);
  }
  if (remember) await page.locator('[name=remember]').check();
  await page.locator('form button[type=submit]').click();
  await page.locator('output, form [role=alert]').first().waitFor();
  if (await page.locator('form [role=alert]').count()) throw Error(await page.locator('form [role=alert]').innerText());
  const code = await page.locator('output').innerText();
  assert.ok(code.length >= 40);
  await page.locator('section button').last().click();
  await page.waitForURL('**/workspace');
  await page.locator('[data-welcome=welcome]').waitFor();
  if (process.env.PREVIEW_FILE) await page.screenshot({path: process.env.PREVIEW_FILE + '.guide.png'});
  assert.equal(await app.evaluate(({ Menu }) => Menu.getApplicationMenu() === null), true);
  await page.locator('[data-welcome=welcome] button').first().click();
  await page.locator('[data-welcome=key] button').first().click();
  await page.locator('[data-welcome=check]').waitFor();
  await page.locator('[data-welcome=skip]').click();
  await page.locator('[data-welcome=reopen]').click();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await api('/api/admin/models/free', 409, { enable: true });
  await api('/api/admin/models', 200);
  await page.goto(origin + '/workspace/admin/home');
  const language = page.locator('form [data-language]');
  const current = await language.getAttribute('data-language');
  const other = current === 'es' ? 'en' : 'es';
  async function editLanguage(code) {
    await language.click();
    await page.locator('[role=menuitemradio][lang=' + code + ']').click();
    await page.locator('form [data-language=' + code + ']').waitFor();
  }
  await page.locator('#headline').fill('Original headline');
  await editLanguage(other);
  assert.equal(await page.locator('#headline').inputValue(), '');
  await page.locator('#headline').fill('Another language');
  await editLanguage(current);
  assert.equal(await page.locator('#headline').inputValue(), 'Original headline');
  const [publication] = await Promise.all([
    page.waitForResponse(response => response.url().endsWith('/api/admin/home') && response.request().method() === 'POST'),
    page.locator('form:has(#headline) button[type=submit]').click(),
  ]);
  assert.equal(publication.status(), 200);
  const published = await api('/api/admin/home', 200);
  assert.equal(published.content.translations[current].headline, 'Original headline');
  assert.equal(published.content.translations[other].headline, 'Another language');
  await page.reload();
  await editLanguage(other);
  assert.equal(await page.locator('#headline').inputValue(), 'Another language');
  await page.locator('#headline').fill('Unpublished page');
  await page.locator('button[aria-haspopup=dialog]').last().click();
  const live = page.getByRole('dialog');
  await live.locator('a[href="/workspace"]').waitFor();
  assert.equal(await live.getByText('Unpublished page').count(), 0);
  await live.getByText('Another language').waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#headline').inputValue(), 'Unpublished page');
  await page.goto(origin + '/');
  await page.getByRole('heading', { name: 'Original headline' }).waitFor();
  await page.locator('main a[href="/workspace"]').click();
  await page.waitForURL('**/workspace');
  await page.locator('.archive-desktop-rail .archive-rail-account button').click();
  await page.getByRole('alertdialog').waitFor();
  await page.keyboard.press('Escape');
  console.log('Setup, published page, draft preservation and sign-out cancellation passed');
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
    await page.goto(origin + '/workspace/settings');
    await page.locator('main section[aria-labelledby=account-heading] button').last().click();
    await page.getByRole('alertdialog').getByRole('button').last().click();
    await page.waitForURL('**/sign-in');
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
  if (remember) {
    const modal = await tools(0);
    const fake = randomBytes(32).toString('hex');
    await modal.locator('#pass').fill(fake);
    await Promise.all([modal.waitForEvent('close'), modal.locator('#submit').click()]);
    const encrypted = await readFile(join(profile, 'key-OPENROUTER'));
    assert.equal(encrypted.includes(fake), false);
    await stop();
  } else {
    await archiveAction(1);
    assert.ok(existsSync(archive));
    assert.equal((await readFile(archive)).includes(text), false);
    await rename(profile, join(home, 'original-profile'));
    await start();
    assert.equal(new URL(page.url()).pathname, '/sign-up');
    await archiveAction(2);
    await start();
    assert.equal(new URL(page.url()).pathname, '/sign-in');
    await signIn(reset.password);
    await checkFiles();
    await stop();
    console.log('Encrypted backup and fresh-profile restore passed');
  }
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
      const modal = await tools(0);
      await Promise.all([modal.waitForEvent('close'), modal.locator('#remove').click()]);
      assert.equal(existsSync(join(profile, 'key-OPENROUTER')), false);
      console.log('Protected key storage and removal passed');
      await stop();
      assert.equal(foreignConnection, false);
      console.log('Port conflict and fresh authentication passed');
    } finally { occupied.close(); }
  }
  console.log('Desktop checks passed');
} finally {
  if (app?.process().exitCode === null) await stop();
  if (!existsSync(pid)) await rm(home, { recursive: true, force: true });
}
