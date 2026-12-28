import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID as uuid } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { startFlow, workspaceRepository, advanceFlow } from '@overdot/db/workspace';
import { withTestDatabase } from './test-database.mjs';
import { taskQueue } from '../packages/db/src/task-queue.ts';
import { executeTask } from '../apps/worker/src/task-worker.ts';

await withTestDatabase(async ({ db, rows }) => {
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise((resolve) => socket.close(resolve));
  const origin = 'http://127.0.0.1:' + port;
  const web = spawn(
    process.execPath,
    ['apps/web/node_modules/next/dist/bin/next', 'start', 'apps/web', '-H', '127.0.0.1', '-p', String(port)],
    {
      env: { ...process.env, OVERDOT_APP_URL: origin },
      stdio: ['ignore', 'ignore', 'inherit'],
    },
  );
  let browser;
  try {
    for (let i = 0; !(await fetch(origin).catch(() => false)); i++) {
      assert.ok(i < 60 && web.exitCode === null);
      await delay(250);
    }
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/google-chrome',
      chromiumSandbox: true,
    });
    const context = await browser.newContext({ locale: 'en-US' });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    page.on('console', (m) => {
      if (m.type() === 'error') console.error(m.text().slice(0, 200));
    });
    const email = uuid() + '@example.test';
    const signup = await page.request.post(origin + '/api/auth/sign-up/email', {
      headers: { origin },
      data: { email, password: uuid(), name: 'Tester' },
    });
    assert.ok(signup.ok(), String(signup.status()));
    const [{ id: owner }] = await rows('select id from "user" where email=$1', [email]);
    const repo = workspaceRepository(db, owner);
    await repo.ensure();
    const [{ id: agent }] = await repo.listAgents();
    const permit = (m) => m.provider === 'deterministic';
    const run = (command) => startFlow(db, owner, command, 'en', permit);
    const started=performance.now();
    await page.goto(origin+'/workspace');
    const welcome=page.locator('[data-welcome="welcome"]');
    await welcome.locator('summary').click();
    await welcome.locator('select').selectOption('documents');
    await welcome.locator('output').filter({hasText:'121'}).waitFor();
    console.log('First local extraction, one choice, ms',Math.round(performance.now()-started));
    await welcome.locator('textarea').fill('EUR: 123.00');
    await welcome.locator('output').filter({hasText:'123'}).waitFor();
    await welcome.locator('textarea').fill('EUR: 987,65');
    await welcome.getByRole('button',{name:'Continue',exact:true}).click();
    const invoice=welcome.locator('[data-first-invoice]');
    assert.match(await invoice.locator('output').innerText(),/987,65/);
    await invoice.locator('input[type=checkbox]').check();
    await invoice.locator('a[download]').waitFor();
    await welcome.locator('[data-welcome=skip]').click();
    await page.locator('[data-welcome=reopen]').click();
    await welcome.locator('summary').click();
    assert.equal(await welcome.locator('select').inputValue(),'documents');
    await welcome.locator('select').selectOption('ask');
    await welcome.locator('textarea').fill('Two words');
    await welcome.locator('output').filter({hasText:'2'}).waitFor();
    await welcome.getByRole('button',{name:'Continue',exact:true}).click();
    assert.equal(await page.locator('#new-prompt').inputValue(),'Two words');
    assert.equal((await rows('select count(*)::int n from task'))[0].n,0);
    const copies=page.locator('[data-local-draft]').first();
    const other=await page.context().newPage();
    await other.goto(origin+'/workspace');
    const remote=other.locator('[data-local-draft]').first();
    await remote.locator('summary').click();
    await other.locator('#new-prompt').fill('Second tab');
    await copies.locator('summary').click();
    await copies.locator('button').first().click();
    await remote.locator('[role=alert]').waitFor();
    await remote.locator('button').first().click();
    assert.equal(await other.locator('#new-prompt').inputValue(),'Second tab');
    await remote.locator('a[download]').waitFor();
    other.once('dialog',d=>d.accept());
    await remote.locator('button').nth(1).click();
    assert.equal(await other.locator('#new-prompt').inputValue(),'Two words');
    await other.close();
    await page.reload();
    await copies.locator('summary').click();
    await copies.locator('button').nth(1).click();
    assert.equal(await page.locator('#new-prompt').inputValue(),'Two words');
    page.once('dialog',d=>d.accept());
    await copies.locator('button').last().click();
    await copies.locator('button').nth(1).waitFor({state:'detached'});
    await page.evaluate(()=>{Storage.prototype.setItem=()=>{throw new DOMException('Full','QuotaExceededError');};});
    await copies.locator('button').first().click();
    await copies.locator('a[download]').waitFor();
    assert.equal(await page.locator('#new-prompt').inputValue(),'Two words');
    await page.goto(origin+'/workspace/atlas?sample=weekly');
    const sample=page.locator('[data-weekly]');
    await sample.locator('button').last().press('Enter');
    assert.match(await sample.locator('output').innerText(),/B/);
    assert.equal((await rows('select count(*)::int n from task'))[0].n,0);
    const template = uuid(),
      id = uuid();
    const save = async (revision) =>
      assert.deepEqual(
        await run({
          action: 'saveBlueprint',
          id: template,
          revision,
          definition: {
            name: 'Invoice',
            description: 'Total',
            topic: 'documents',
            format: 'text',
            cap: 6,
            parameters: [{ type: 'number', required: true }],
            steps: [false, true].map((review) => ({
              role: 'Analyst',
              prompt: review ? 'Verify $value1' : 'Check $input $value1',
              expect: '',
              review,
              manual: false,
              independent: false,
            })),
          },
        }),
        { id: template },
      );
    await save(0);
    await save(1);
    assert.deepEqual(
      await run({
        action: 'useBlueprint',
        template,
        revision: 1,
        agents: [agent, agent],
        input: 'Invoice',
        values: ['31'],
        confirm: true,
        id,
      }),
      { id },
    );
    await page.goto(origin + '/workspace/store');
    const studio = page.locator('#blueprints');
    await studio.locator(':scope > summary').click();
    const select = studio.locator('select').nth(2);
    const factory=studio.locator('[data-factory]');
    const lab=studio.locator('[data-lab="1"]');
    await factory.locator('[data-create-order]').click();
    await lab.waitFor();
    assert.match(await lab.locator('output').first().innerText(),/3\/3/);
    await lab.locator('textarea').first().fill('{"result":79}');
    assert.match(await lab.locator('output').first().innerText(),/2\/3/);
    await page.locator('a[href="/workspace/projects"]:visible').first().click();
    await page.waitForURL('**/workspace/projects');
    await page.goBack();
    await lab.locator('output').first().filter({hasText:'2/3'}).waitFor();
    assert.equal(await lab.locator('textarea').first().inputValue(),'{"result":79}');
    const download=page.waitForEvent('download');
    await lab.getByRole('button',{name:'Download tests'}).click();
    const savedTests=await (await download).path();
    await lab.locator('textarea').first().fill('{"result":121}');
    page.once('dialog',d=>d.accept());
    await lab.locator('input[type=file]').setInputFiles(savedTests);
    await page.waitForFunction(()=>document.querySelector('[data-lab="1"] textarea')?.value==='{"result":79}');
    const sheet=studio.locator('[data-sheet]');
    await sheet.locator('summary').click();
    assert.ok(!(await sheet.locator('pre').innerText()).includes('function total'));
    assert.equal((await rows('select count(*)::int n from task'))[0].n,1);
    await studio.getByRole('button',{name:'Save · v1'}).click();
    await studio.locator('[data-staff]').waitFor();
    assert.equal((await rows('select count(*)::int n from task'))[0].n,1);
    await lab.getByRole('button',{name:'Save cases on this device'}).click();
    await studio.locator('[data-quality]').getByText(/1 → 2 .*2\/3/).waitFor();
    await page.reload();
    await lab.getByText('Saved on this device',{exact:false}).waitFor({state:'attached'});
    assert.equal(await lab.locator('textarea').first().inputValue(),'{"result":79}');
    await studio.locator('#process-name').fill('Revised');
    await studio.locator('[data-changes]').last().locator('summary').click();
    assert.match(await studio.locator('[data-changes]').last().innerText(),/Revised/);
    console.log('Factory routes, private examples, draft save and revision comparison passed');
    await select.selectOption(template + '-2');
    await studio.locator('input[type=number][required]').fill('123');
    await select.selectOption(template + '-1');
    await studio
      .locator('a[href$="' + id + '"]')
      .first()
      .waitFor();
    const queue = taskQueue(db);
    async function execute() {
      const claim = await queue.claim(10000);
      assert.ok(claim);
      await executeTask(queue, claim, new AbortController().signal, 10000);
      await advanceFlow(db, () => []);
    }
    const office = studio.locator('a[href$="' + id + '"]');
    await studio.locator('input[type=number][required]').fill('42');
    await execute();
    await office.filter({ hasText: 'Approval required' }).waitFor();
    assert.equal(await studio.locator('input[type=number][required]').inputValue(), '42');
    const [chain] = await rows('select revision,current_task from work_chain where id=$1', [id]);
    const decision = {
      action: 'decision',
      id,
      revision: chain.revision,
      task: chain.current_task,
      approve: true,
    };
    assert.deepEqual(await run(decision), { id });
    assert.equal(await run(decision), 'revisionConflict');
    await execute();
    await office.filter({ hasText: 'Completed' }).waitFor();
    await page.reload();
    await office.filter({ hasText: 'Completed' }).waitFor();
    await office.click();
    await page.waitForURL('**/workspace/tasks?view=office#flow-' + id);
    await page.goBack();
    await page.waitForLoadState('networkidle');
    await select.selectOption(template + '-2');
    await office.waitFor({state:'detached'});
    assert.equal(await office.count(), 0);
    const launch = studio.locator('div.bg-sidebar').last();
    await launch.locator('textarea').first().fill('Invoice');
    await launch.locator('input[required]').fill('42');
    await launch.locator('input[type=checkbox]').check();
    let submissions = 0;
    page.on('request', (req) => {
      if (req.url() === origin + '/api/flows') submissions++;
    });
    await launch.locator('button').evaluate((b) => {
      b.click();
      b.click();
    });
    await launch.locator('a[href*="#flow-"]').waitFor();
    const [count] = await rows(
      'select count(*)::int n from work_chain where blueprint_id=$1 and blueprint_revision=2',
      [template],
    );
    assert.equal(count.n, 1);
    assert.equal(submissions, 1);
    await launch.locator('a[href*="#flow-"]').click();
    await page.waitForURL('**/workspace/tasks#flow-*');
    await page.goto(origin + '/workspace/factory');
    const controls=studio.locator('button:visible,input:visible,select:visible,textarea:visible,summary:visible,a:visible');
    await factory.locator('[data-create-order]').click();
    for(const phase of ['design','staffing','testing','launch','monitor']){
      await page.locator('[data-phase="'+phase+'"]').press('Enter');
      assert.ok(await controls.count()<=25,phase);
    }
    const board=page.locator('[data-board]');
    await board.locator('article').first().waitFor();
    assert.equal(await board.locator('article').count(),2);
    await board.getByText('Compare two runs',{exact:true}).click();
    await board.getByRole('button',{name:'Load recorded replies'}).click();
    await board.locator('pre').first().waitFor();
    assert.equal(await board.locator('pre').count(),2);
    await page.locator('[data-performance] summary').click();
    await page.locator('[data-performance] output').first().waitFor();
    await page.locator('[data-phase="design"]').click();
    await page.locator('[data-templates] > summary').click();
    await page.locator('[data-library] summary').click();
    assert.equal(await page.locator('[data-library] article').count(),2);
    await page.setViewportSize({width:390,height:844});
    assert.ok(await board.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    console.log('Factory board, replies, agent metrics and revision library passed');
    await page.goto(origin + '/workspace/practice');
    const library = page.locator('#cases');
    await library.locator('summary').focus();
    await page.keyboard.press('Enter');
    const file = library.locator('input[type=file]');
    const upload = (sample) =>
      file.setInputFiles({
        name: 'case.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify({ version: 1, sample })),
      });
    await upload({ invalid: true });
    await library.getByRole('alert').waitFor();
    await upload({ category: 'Tickets', prompt: '20 - 3', expected: '@exact 17', evidence: '17' });
    const output = library.locator('a[download]');
    await output.waitFor();
    assert.equal(
      JSON.parse(decodeURIComponent((await output.getAttribute('href')).split(',')[1])).sample.expected,
      '@exact 17',
    );
    assert.equal((await rows('select * from learning_case')).length, 0);
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await library.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    assert.deepEqual(errors, []);
    console.log('Studio revisions, live approval, completion, refresh, navigation and double click passed');
  } finally {
    await browser?.close();
    web.kill();
  }
});
