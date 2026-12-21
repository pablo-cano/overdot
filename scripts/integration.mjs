import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { flowAction, parseAtlas } from '@overdot/core';
import { advanceFlow, atlasView, budgets, localArtifactStore, parallelWork, startFlow, workspaceRepository } from '@overdot/db/workspace';
import { executeTask } from '../apps/worker/src/task-worker.ts';
import { documentWorker } from '../apps/worker/src/document-work.ts';
import { reserveRequest } from '../packages/db/src/budgets.ts';
import { taskQueue } from '../packages/db/src/task-queue.ts';
import { withTestDatabase } from './test-database.mjs';

await withTestDatabase(async ({ db, root, rows }) => {
  const owner = randomUUID();
  const other = randomUUID();
  for (const id of [owner, other]) {
    await rows('insert into "user"(id,name,email) values($1,$2,$3)', [id, 'Example', id + '@example.test']);
    await workspaceRepository(db, id).ensure();
  }
  const [{ id: agent }] = await workspaceRepository(db, owner).listAgents();
  const [{ id: writer }] = await rows("insert into agent(owner_id,name) values ($1,'Reviewer') returning id", [owner]);
  const [{ id: project }] = await rows("insert into project(owner_id,name,objective) values ($1,'Test','Review') returning id", [owner]);
  const queue = taskQueue(db);
  const documents = documentWorker(db, localArtifactStore(root));
  const post = (body, actor = owner) => startFlow(db, actor, flowAction.parse(body), 'en', m => m.provider === 'deterministic');
  async function execute() {
    const task = await queue.claim(8000);
    assert.ok(task);
    assert.equal(task.provider, 'deterministic');
    await executeTask(queue, task, new AbortController().signal, 8000, undefined, undefined, undefined, documents);
    return task.id;
  }

  const group = {
    action: 'parallel', id: randomUUID(), objective: 'Review the report', project,
    branches: [{ agent, role: 'Benefits' }, { agent: writer, role: 'Risks' }],
  };
  assert.deepEqual(await post(group), { id: group.id });
  assert.equal(await post(group), 'idempotencyConflict');
  assert.equal((await parallelWork(db, other)).groups.length, 0);
  assert.equal(new Set(await Promise.all([execute(), execute()])).size, 2);
  const review = { action: 'closeGroup', id: group.id, review: 'Both reviewed' };
  const closures = await Promise.all([post(review), post(review)]);
  assert.equal(closures.filter(r => r.id === group.id).length, 1);
  assert.equal(closures.filter(r => r === 'revisionConflict').length, 1);

  const id = randomUUID();
  const input = parseAtlas('market,returned,total\nA,21,24\nB,15,24');
  assert.deepEqual(await post({ action: 'atlas', id, confirmed: true, input, previous: null }), { id });
  for (let i = 0; i < 3; i++) {
    await execute();
    assert.ok(await advanceFlow(db, () => []));
  }
  const [pending] = await atlasView(db, owner);
  assert.equal(pending.status, 'waiting');
  assert.equal(pending.verified, true);
  assert.equal((await atlasView(db, other)).length, 0);
  const decision = { action: 'decision', id, task: pending.task, revision: pending.revision, approve: true };
  assert.equal(await post(decision, other), 'revisionConflict');
  const decisions = await Promise.all([post(decision), post(decision)]);
  assert.equal(decisions.filter(r => r === 'revisionConflict').length, 1);
  await execute();
  await advanceFlow(db, () => []);
  assert.ok((await atlasView(db, owner))[0].file);
  assert.equal(await queue.claim(8000), undefined);

  const expire = id => rows("update task set lease_until=clock_timestamp()-interval '1 second' where id=$1", [id]);
  const state = async id => (await rows('select state from task where id=$1', [id]))[0].state;
  async function interrupt(kind) {
    const [{ id }] = await rows(`insert into task(owner_id,request_id,agent_id,provider,instructions,locale,title,objective,document_format)
      values($1,gen_random_uuid(),$2,'deterministic','','en','Report','Summarize',$3) returning id`, [owner, agent, kind === 'sent' ? 'pdf' : null]);
    if (kind === 'connector') {
      await rows('update task set connector_pin=$1 where id=$2', [{ id: randomUUID(), revision: 1 }, id]);
    }
    const claim = await queue.claim(8000);
    assert.equal(claim.id, id);
    if (kind !== 'before') {
      assert.equal(await queue.beginDispatch(claim), true);
      assert.equal(await queue.beginDispatch(claim), false);
    }
    if (kind === 'saved') assert.ok(await queue.checkpoint(claim, { reply: 'Saved', wordCount: null }));
    await expire(id);
    assert.equal(await queue.renew(claim, 8000), false);
    const sweeps = await Promise.all([queue.reconcileExpired(), queue.reconcileExpired()]);
    assert.equal(sweeps[0] + sweeps[1], 1);
    assert.equal(await queue.reconcileExpired(), 0);
    assert.equal(await queue.settle(claim, 'interrupted'), undefined);
    assert.equal(await queue.checkpoint(claim, { reply: 'Late', wordCount: null }), false);
    if (kind === 'before') {
      assert.equal(await state(id), 'retry_wait');
      await rows('update task set available_at=now() where id=$1', [id]);
      assert.equal(await execute(), id);
      assert.equal(await state(id), 'completed');
    } else {
      assert.equal(await state(id), kind === 'saved' ? 'completed' : 'failed');
      assert.equal(await queue.claim(8000), undefined);
      const attempts = await rows('select reply from task_attempt where task_id=$1', [id]);
      assert.equal(attempts.length, 1);
      if (kind === 'saved') assert.equal(attempts[0].reply, 'Saved');
    }
  }
  for (const phase of ['before', 'sent', 'connector', 'saved']) await interrupt(phase);
  console.log('Concurrent recovery, stale claims, uncertain dispatch and durable result passed');


  const cap = { scope: 'project', id: project, limit: 1, revision: 0, used: 0, reset: false };
  assert.equal((await budgets(db, owner, owner, cap))[0].limit, 1);
  const requests = [agent, writer].map(agentId => db.transaction(tx =>
    reserveRequest(tx, { ownerId: owner, agentId, projectId: project })));
  assert.deepEqual((await Promise.all(requests)).sort(), [false, true]);
  assert.equal((await budgets(db, owner, owner)).find(r => r.id === project).used, 1);
  console.log('Integration checks passed');
});
