import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { parseEnv } from 'node:util';
import { chromium } from 'playwright-core';

const env = parseEnv(await readFile(process.argv[2], 'utf8'));
assert.match(env.COMPOSE_PROJECT_NAME, /^overdot-easy-[a-f0-9]{10}$/u);
const origin = 'http://127.0.0.1:' + Number(env.LOCAL_PORT);
const account = { name: 'Test', email: 'personal@example.test', password: randomBytes(24).toString('hex') };
const browser = await chromium.launch({ chromiumSandbox: true });
try {
  const page = await browser.newPage({ locale: 'es-ES', viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(20000);
  await page.context().addCookies([{ url: origin, name: 'overdot_locale', value: 'es' }]);
  const api = page.request;
  const post = (path, data, extra = {}) => api.post(origin + path, { data, headers: { origin, ...extra } });
  const activation = { 'x-overdot-activation': env.OWNER_CODE };
  const path = '/api/personal/owner';
  assert.equal((await post('/api/desktop/owner', account)).status(), 404);
  assert.equal((await post(path, account)).status(), 403);
  assert.equal((await post(path, account, { ...activation, origin: 'https://other.invalid' })).status(), 403);
  assert.equal((await post('/api/auth/sign-up/email', account)).status(), 400);
  await page.goto(origin);
  await page.waitForURL('**/sign-up');
  await page.locator('#activation').waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  if (process.env.PREVIEW_FILE) await page.screenshot({path: process.env.PREVIEW_FILE, fullPage: true});
  for (const [field, value] of Object.entries({ ...account, confirm: account.password, activation: env.OWNER_CODE }))
    await page.locator('#' + field).fill(value);
  await page.locator('form button[type=submit]').click();
  await page.locator('output').waitFor();
  await page.locator('section button').last().click();
  await page.waitForURL('**/workspace');
  assert.equal((await post(path, account, activation)).status(), 403);
  assert.equal((await api.get(origin + '/api/admin/models')).status(), 200);
  console.log('Protected first run, blocked sign-up and activation replay passed');
  const agent = await (await post('/api/agents', { name: 'Demo', provider: 'deterministic', instructions: '' })).json();
  const project = await (await post('/api/projects', { name: 'Test', objective: 'Check the installation' })).json();
  const file = await post('/api/files?filename=Example.txt&projectId=' + project.id, Buffer.from('Hello world.'),
    { 'content-type': 'application/octet-stream' });
  assert.equal(file.status(), 201);
  const input = await file.json();
  const fields = { agentId: agent.id, project: { projectId: project.id, includeKnowledge: false }, attachmentIds: [input.id] };
  const chat = await post('/api/conversations', { ...fields, prompt: 'Count the words in this sentence.' });
  assert.equal(chat.status(), 201);
  const job = { ...fields, requestId: randomUUID(), objective: 'Prepare a report', documentFormat: 'pdf' };
  const task = await (await post('/api/tasks', job)).json();
  assert.ok(task.id);
  assert.equal((await (await post('/api/tasks', job)).json()).id, task.id);
  const read = async path => (await api.get(origin + path)).json();
  for (let i = 0; i < 80; i++) {
    await delay(500);
    if ((await read('/api/tasks/' + task.id)).state === 'completed') break;
  }
  assert.equal((await read('/api/tasks/' + task.id)).state, 'completed');
  assert.equal((await read('/api/conversations/' + (await chat.json()).id)).turns[0].state, 'completed');
  const [pdf] = await read('/api/files?taskId=' + task.id);
  assert.equal(pdf.format, 'pdf');
  for (const obj of [input, pdf]) {
    const bytes = await (await api.get(origin + '/api/files/' + obj.id)).body();
    assert.equal(createHash('sha256').update(bytes).digest('hex'), obj.sha256);
  }
  console.log('Chat, task deduplication, attachment, PDF and SHA-256 passed');
} finally { await browser.close(); }
