import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';
import { withTestDatabase } from './test-database.mjs';
import {
  organizationRepository,
  workspaceRepository,
  startFlow,
  flowView,
  advanceFlow,
  policies,
} from '@overdot/db/workspace';
import { taskQueue } from '../packages/db/src/task-queue.ts';
import { executeTask } from '../apps/worker/src/task-worker.ts';
await withTestDatabase(async ({ db, rows, root, url }) => {
  const [actor, other, reviewer, third] = Array.from({ length: 4 }, () => uuid());
  for (const user of [actor, other, reviewer, third]) {
    await rows('insert into "user"(id,name,email) values($1,$2,$3)', [user, 'User', user + '@example.test']);
    await workspaceRepository(db, user).ensure();
  }
  const { id: org } = await organizationRepository(db, actor).mutate({ action: 'create', name: 'Shared' });
  const owner = 'org_' + org;
  for (const member of [reviewer, third])
    await rows("insert into organization_member(organization_id,account_id,role) values($1,$2,'admin')", [
      org,
      member,
    ]);
  const [{ id: agent }] = await workspaceRepository(db, owner).listAgents();
  const permit = (m) => m.provider === 'deterministic';
  const run = (command, person = actor) => startFlow(db, owner, command, 'en', permit, person);
  const id = uuid(),
    plan = {
      action: 'chain',
      agent,
      id,
      quorum: 2,
      steps: [
        { prompt: 'Review an invoice', review: false },
        { prompt: 'Check total', review: false },
      ],
    };
  assert.equal(await run(plan, other), 'forbidden');
  assert.equal(await policies(db, owner, other), undefined);
  const rule = {
    scope: 'workspace',
    target: 'workspace',
    revision: 0,
    limits: { slots: 1, requests: 1, minutes: 3, tools: 1, retries: 0, children: 0 },
  };
  assert.ok(await policies(db, owner, actor, rule));
  assert.equal(await policies(db, owner, actor, rule), undefined);
  assert.deepEqual(await run(plan), { id });
  assert.equal(await run(plan), 'idempotencyConflict');
  const queue = taskQueue(db);
  async function execute() {
    const claim = await queue.claim(10000);
    assert.ok(claim);
    await executeTask(queue, claim, new AbortController().signal, 10000);
    await advanceFlow(db, () => []);
    return claim;
  }
  const task = await execute();
  assert.equal(task.initiatorId, actor);
  assert.ok(task.deadlineAt);
  const view = async () => (await flowView(db, owner)).chains[0];
  const waiting = await view();
  assert.equal(waiting.status, 'waiting');
  const choice = { action: 'decision', id, revision: waiting.revision, task: waiting.task, approve: true };
  assert.equal(await run(choice), 'forbidden');
  assert.equal(await run(choice, other), 'forbidden');
  assert.deepEqual(await run(choice, reviewer), { id });
  assert.equal(await run(choice, reviewer), 'revisionConflict');
  assert.equal((await view()).status, 'waiting');
  assert.ok(
    await policies(db, owner, actor, {
      ...rule,
      revision: 1,
      limits: { ...rule.limits, quorum: 2, voteMinutes: 30 },
    }),
  );
  assert.equal(await run(choice, third), 'revisionConflict');
  choice.revision = (await view()).revision;
  assert.deepEqual(await run(choice, third), { id });
  await rows(
    "update workflow_vote set created_at=now()-interval '31 minutes' where chain_id=$1 and revision=$2",
    [id, choice.revision],
  );
  assert.deepEqual(await run(choice, reviewer), { id });
  assert.equal((await view()).status, 'waiting');
  assert.equal(await run(choice, third), 'revisionConflict');
  choice.revision = (await view()).revision;
  assert.deepEqual(await Promise.all([run(choice, reviewer), run(choice, third)]), [{ id }, { id }]);
  assert.ok(await policies(db, owner, actor, { ...rule, revision: 2 }));
  await execute();
  assert.equal((await view()).status, 'done');
  assert.equal((await flowView(db, other)).chains.length, 0);
  const {monitor}=await import('@overdot/db/workspace');
  const shared=await monitor(db,owner,false,true);
  assert.equal(shared.telemetry,undefined);
  const recent=shared.week.find(day=>day.done>0);
  assert.ok(recent.p99>=recent.p95 && recent.p95>=recent.median);
  assert.ok((await monitor(db,actor,true,true)).telemetry.size>0);
  console.log('Team isolation, shared approval, duplicate vote and task limits passed');
  const { apps, v1, localArtifactStore } = await import('@overdot/db/workspace');
  const { grants, openAPI } = await import('@overdot/core');
  const { createServer } = await import('node:http');
  const { once } = await import('node:events');
  assert.ok(openAPI().paths['/api/v1/tasks']);
  const { keys, token } = await apps(db, owner, actor, { action: 'issue', label: 'App', days: 1, grants });
  const app = keys[0].id;
  const { deviceCall, connectView } = await import('@overdot/db/workspace');
  const { deviceMessage } = await import('@overdot/core');
  const api = createServer(async (req, res) => {
    try {
      let body = '';
      for await (const chunk of req) body += chunk;
      const request = new Request(base + req.url, {
        method: req.method,
        headers: req.headers,
        body: body || undefined,
      });
      if (req.url === '/api/connect/device') {
        const reply = await deviceCall(
          db,
          request.headers.get('authorization')?.slice(7) ?? '',
          deviceMessage.parse(await request.json()),
        );
        res.writeHead(reply ? 200 : 403, { 'content-type': 'application/json' });
        res.end(JSON.stringify(reply ?? {}));
        return;
      }
      const result = await v1(
        db,
        { permit: async () => permit, store: localArtifactStore(root) },
        request,
        (r) => r.json(),
      );
      if (req.headers.accept === 'text/event-stream' && result.status === 200) {
        const { streamStatus } = await import('@overdot/db/workspace');
        const { streamSnapshots } = await import('../apps/web/src/server/status-stream.ts');
        const next = () => streamStatus(db, request);
        const stream = streamSnapshots(request, await next(), next);
        res.writeHead(stream.status, { ...Object.fromEntries(stream.headers), ...result.headers });
        const reader = stream.body.getReader();
        res.on('close', () => reader.cancel().catch(() => {}));
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) break;
          res.write(chunk.value);
        }
        res.end();
        return;
      }
      res.writeHead(result.status, { 'content-type': 'application/json', ...result.headers });
      res.end(JSON.stringify(result.data));
    } catch {
      res.writeHead(500);
      res.end('{}');
    }
  }).listen(0, '127.0.0.1');
  await once(api, 'listening');
  const base = 'http://127.0.0.1:' + api.address().port;
  try {
    const http = async (path, data, key = token, nonce = uuid()) => {
      const res = await fetch(base + '/api/v1/' + path, {
        method: data ? 'POST' : 'GET',
        headers: {
          authorization: 'Bearer ' + key,
          'idempotency-key': nonce,
          'content-type': 'application/json',
        },
        body: JSON.stringify(data),
      });
      return { status: res.status, ...(await res.json()) };
    };
    assert.equal((await http('agents', undefined, 'bad')).status, 401);
    assert.equal((await http('agents')).items[0].id, agent);
    const nonce = uuid(),
      body = { agentId: agent, objective: 'Count the words in a small text' };
    const [a, b] = await Promise.all([http('tasks', body, token, nonce), http('tasks', body, token, nonce)]);
    assert.equal(a.status, 200);
    assert.equal(a.id, b.id);
    assert.equal((await http('tasks', { ...body, objective: 'Other' }, token, nonce)).status, 409);
    assert.equal((await execute()).id, a.id);
    assert.ok((await http('results/' + a.id)).result);
    assert.equal((await http('tasks/' + task.id)).status, 404);
    assert.ok((await http('events/' + a.id)).items.length);
    const restricted = await apps(db, owner, actor, {
      action: 'issue',
      label: 'Reader',
      days: 1,
      grants: ['tasks:read'],
    });
    assert.equal((await http('tasks/' + a.id, undefined, restricted.token)).status, 404);
    assert.equal((await http('tasks', body, restricted.token)).status, 403);
    assert.ok((await apps(db, owner, actor)).log.some((l) => l.status === 403));
    const projectId = uuid();
    await rows("insert into project(id,owner_id,name,objective) values ($1,$2,'North','Read')", [
      projectId,
      owner,
    ]);
    const doc = await http('documents', { projectId, text: 'Sample document' });
    assert.equal(doc.status, 200);
    assert.equal((await http('documents/' + doc.id)).text, 'Sample document');
    assert.equal((await http('usage')).status, 200);
    const { createRequire } = await import('node:module');
    const require = createRequire(new URL('../packages/agents/package.json', import.meta.url));
    const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
    const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');
    const client = new Client({ name: 'fixture', version: '1.0.0' });
    try {
      await client.connect(
        new StdioClientTransport({
          command: process.execPath,
          args: ['--import', 'tsx', 'packages/agents/src/overdot-mcp.ts'],
          env: { OVERDOT_API_KEY: token, OVERDOT_URL: base, OVERDOT_MCP_WRITES: 'create_task' },
        }),
      );
      const tools = (await client.listTools()).tools.map((t) => t.name);
      assert.ok(tools.includes('create_task') && !tools.includes('cancel_task'));
      const invoke = (name, args) => client.callTool({ name, arguments: args });
      assert.ok((await invoke('cancel_task', { id: a.id })).isError);
      const request = { requestId: uuid(), ...body };
      const task = (await invoke('create_task', request)).structuredContent;
      assert.ok(task?.id);
      assert.deepEqual((await invoke('create_task', request)).structuredContent, task);
      assert.equal((await execute()).id, task.id);
      assert.ok((await invoke('get_task_result', task)).structuredContent.result);
      console.log('External MCP stdio discovery, restricted tools, replay and Worker result passed');
    } finally {
      await client.close();
    }
    const { OverdotClient } = await import('../packages/sdk/src/index.ts');
    const sdk = new OverdotClient({ baseUrl: base, apiKey: token });
    assert.equal((await sdk.capabilities()).version, 'v1');
    assert.throws(() => new OverdotClient({ baseUrl: 'http://example.test', apiKey: token }));
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(sdk.agents.list(undefined, { signal: controller.signal }));
    const { scaffold, packageFiles, simulate, manifest } = await import(
      '../packages/extension-sdk/src/index.ts'
    );
    const ext = scaffold('invoice_check');
    assert.equal(simulate(ext, 'example'), '1090 EUR');
    assert.ok(!manifest.safeParse({ ...ext, command: 'invalid' }).success);
    assert.ok(!manifest.safeParse({ ...ext, permissions: [] }).success);
    const { studioRepository } = await import('@overdot/db/workspace');
    const store = studioRepository(db, owner);
    const recipe = packageFiles(ext)['store.json'];
    const published = await store.change(actor, { action: 'publish', recipe }, 'en');
    assert.ok(published.id);
    const install = { action: 'install', series: published.id, revision: 1, requestId: uuid() };
    assert.equal(await store.change(other, install, 'en'), 'forbidden');
    const installed = await store.change(actor, install, 'en');
    assert.ok(installed.id);
    const created = await sdk.tasks.create({ ...body, agentId: installed.id });
    const claim = await execute();
    assert.equal(claim.id, created.id);
    assert.equal(claim.skills[0].name, recipe.skills[0].name);
    assert.ok((await sdk.tasks.wait(created.id)).result);
    assert.equal((await sdk.tasks.waitAll([created.id, a.id])).length, 2);
    console.log(
      'SDK cancellation, extension validation, Store review, skill assignment and task result passed',
    );
    const { blueprintView } = await import('@overdot/db/workspace');
    const template = uuid();
    const part = {
      role: 'Check',
      prompt: 'Review $input with $value1 on $value2',
      expect: '',
      review: false,
      manual: false,
      independent: false,
    };
    const definition = {
      quorum: 2,
      name: 'Invoice',
      description: 'Recheck the amount',
      topic: 'documents',
      format: 'text',
      cap: 4,
      parameters: [
        { type: 'number', required: true },
        { type: 'date', required: false },
      ],
      steps: [
        part,
        {
          ...part,
          role: 'Audit',
          prompt: 'Verify the supplied evidence for $value1',
          source: 1,
          review: true,
        },
      ],
    };
    const save = { action: 'saveBlueprint', definition, id: template, revision: 0 };
    assert.deepEqual(await run(save), { id: template });
    const use = { quorum: 1, id: template, revision: 1, input: 'invoice', agents: [agent, agent] };
    await assert.rejects(sdk.blueprints.run({ ...use, values: ['12', '2026-02-31'] }));
    await assert.rejects(sdk.blueprints.run({ ...use, values: [] }));
    const { pair, inspectText } = await import('../packages/sdk/src/connect.ts');
    const { writeFile, symlink } = await import('node:fs/promises');
    const { join } = await import('node:path');
    await writeFile(join(root, 'local.txt'), 'Local test data');
    await symlink(join(root, 'local.txt'), join(root, 'link.txt'));
    for (const invalid of ['../local.txt', 'link.txt', 'local.txt:stream'])
      await assert.rejects(inspectText(root, invalid));
    const control = (action) => connectView(db, owner, actor, action);
    const { code } = await control({ action: 'register', label: 'Test' });
    const deviceClient = await pair(base, code);
    await assert.rejects(pair(base, code));
    const [{ id: device }] = (await control()).devices;
    assert.equal(await connectView(db, owner, other), undefined);
    for (const amount of ['10', '27']) {
      const { id: workflow } = await sdk.blueprints.run({ ...use, values: [amount] });
      const first = await execute();
      assert.ok(first.prompt.includes('with ' + amount));
      let snapshot = await sdk.workflows.get(workflow);
      assert.equal(snapshot.state, 'waiting');
      const assign = { action: 'assign', device, flow: workflow, revision: snapshot.revision };
      assert.equal(await connectView(db, owner, reviewer, assign), undefined);
      const {
        jobs: [job],
      } = await control(assign);
      assert.equal(await control(assign), undefined);
      snapshot = await sdk.workflows.get(workflow);
      assert.equal(
        await run(
          {
            action: 'decision',
            id: workflow,
            approve: true,
            task: snapshot.taskId,
            revision: snapshot.revision,
          },
          reviewer,
        ),
        'busy',
      );
      const success = await deviceClient(root, 'local.txt', async () => {
        assert.equal((await control()).jobs[0].state, 'running');
        if (amount === '27') await control({ action: 'cancel', job: job.id });
        return true;
      });
      assert.equal(success, amount === '10');
      if (success) assert.deepEqual((await control()).jobs[0].result, { words: 3, bytes: 15, lines: 1 });
      if (amount === '10')
        assert.deepEqual(await run({ ...save, revision: 1, definition: { ...definition, name: 'Edited' } }), {
          id: template,
        });
      assert.deepEqual(
        await run(
          {
            action: 'decision',
            id: workflow,
            approve: true,
            task: snapshot.taskId,
            revision: snapshot.revision,
          },
          reviewer,
        ),
        { id: workflow },
      );
      const pending = await sdk.workflows.wait(workflow);
      assert.equal(pending.state, 'waiting');
      assert.equal(pending.votes, 1);
      assert.equal(pending.quorum, 2);
      assert.deepEqual(
        await run(
          {
            action: 'decision',
            id: workflow,
            approve: true,
            task: snapshot.taskId,
            revision: snapshot.revision,
          },
          third,
        ),
        { id: workflow },
      );
      const second = await execute();
      const [{ event_data }] = await rows('select event_data from task where id=$1', [second.id]);
      assert.equal(event_data.deviceCounts?.words, amount === '10' ? 3 : undefined);
      assert.equal((await sdk.workflows.get(workflow)).state, 'done');
      assert.ok((await sdk.tasks.result(second.id)).result);
      const item = (await blueprintView(db, owner)).runs.find((r) => r.id === workflow);
      assert.equal(item.trail.at(-1)?.task,second.id);
      assert.deepEqual(item.trail.map(e=>e.step),[1,2]);
      assert.ok(item.trail.every(e=>!('objective' in e)&&!('reply' in e)));
      if (amount === '10') {
        const { studioTools, caseLibrary, platformActivity, taskRepository } = await import(
          '@overdot/db/workspace'
        );
        const office = await taskRepository(db, owner).office({}, false);
        assert.ok(office.rows.length);
        const original = (await caseLibrary(db, owner)).originals.find((o) => o.id === second.id);
        assert.ok(original);
        const learning = {
          action: 'saveCase',
          id: uuid(),
          agent,
          revision: 0,
          sample: {
            category: 'Review',
            source: { lane: 'task', id: second.id },
            prompt: original.prompt,
            expected: 'Check the counts',
            evidence: 'Three words confirmed locally',
          },
        };
        assert.equal(await studioTools(db, owner, other, learning, 'en', permit), 'forbidden');
        assert.deepEqual(await studioTools(db, owner, actor, learning, 'en', permit), {});
        const activity = await platformActivity(db, owner, actor);
        assert.ok(activity.calls.some((a) => a.errors > 0));
        assert.ok(activity.devices.some((d) => d.state === 'done' && d.flow === workflow));
        assert.equal(await platformActivity(db, owner, other), undefined);
        console.log('Office, Studio, API audit, Connect and Learning handoff passed');
      }
      assert.equal(item.revision, 1);
      assert.equal(item.status, 'done');
    }
    await control({ action: 'revoke', device });
    await assert.rejects(deviceClient(root, 'local.txt', async () => true));
    console.log('Device pairing, one-use code, local counts, cancellation, approval and revocation passed');
    console.log('Typed inputs, two approved runs, fixed revision, Studio status and API result passed');
    const {taskRequestAllowed}=await import('../packages/db/src/governance.ts');
    const policy={scope:'application',target:app,revision:0,limits:{sharedRequests:1,inputTokens:10,outputTokens:20}};
    assert.ok(await policies(db,owner,actor,policy));
    assert.equal(await policies(db,other,other,policy),undefined);
    const reserve=id=>db.transaction(async tx=>{
      const admit=await taskRequestAllowed(tx,{id,ownerId:owner,agentId:agent,projectId:null,attemptCount:1});
      if(!admit)return false;
      await admit();
      return true;
    });
    const admitted=await Promise.all([reserve(created.id),reserve(a.id)]);
    assert.equal(admitted.filter(Boolean).length,1);
    assert.equal((await policies(db,owner,actor)).find(r=>r.target===app).reserved,1);
    assert.deepEqual((await rows('select admission from task where id=$1',[admitted[0]?a.id:created.id]))[0].admission.reason,'sharedRequests');
    console.log('Concurrent application policy reservation and scope isolation passed');
    const { token: rotated } = await apps(db, owner, actor, { action: 'rotate', id: app });
    assert.equal((await http('agents')).status, 401);
    assert.equal((await http('tasks/' + a.id, undefined, rotated)).state, 'completed');
    await rows('update external_app set window_at=now(),calls=60 where id=$1', [app]);
    const limited = await fetch(base + '/api/v1/agents', { headers: { authorization: 'Bearer ' + rotated } });
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get('retry-after')) > 0);
    assert.equal(limited.headers.get('x-ratelimit-remaining'), '0');
    await rows("update external_app set expires=now()-interval '1 minute' where id=$1", [app]);
    assert.equal((await http('agents', undefined, rotated)).status, 401);
    await apps(db, owner, actor, { action: 'revoke', id: app });
    assert.equal((await http('agents', undefined, rotated)).status, 401);
    console.log(
      'HTTP API, scoped results, upload integrity, audit, concurrent idempotency, rotation and revocation passed',
    );
  } finally {
    api.close();
  }
});
