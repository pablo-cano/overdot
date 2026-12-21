import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { advanceFlow, budgets, workspaceRepository } from '@overdot/db/workspace';
import { turnQueue } from '../packages/db/src/queue.ts';

export async function coordination({ db, rows, owner, other, queue, agent, post, execute }) {
  const [{ id: otherAgent }] = await workspaceRepository(db, other).listAgents();
  const ready = async (principal, worker, age, priority) => (await rows(`insert into task
    (owner_id,request_id,agent_id,provider,instructions,locale,title,objective,available_at,priority,queue_rank)
    values ($1,gen_random_uuid(),$2,'deterministic','','en','Review','Check totals',
    statement_timestamp()-make_interval(mins=>$3),$4,1) returning id`, [principal, worker, age, priority]))[0].id;
  const old = await ready(owner, agent, 16, -1);
  const recent = await ready(owner, agent, 1, 1);
  const future = await ready(owner, agent, -60, 1);
  const peer = await ready(other, otherAgent, 0, 0);
  const lock = await db.$client.connect();
  try {
    await lock.query('begin');
    await lock.query('select 1 from task where owner_id=$1 for update', [owner]);
    const next = await queue.claim(8000);
    assert.equal(next?.id, peer);
    await queue.settle(next, 'tool_unavailable');
  } finally {
    await lock.query('rollback');
    lock.release();
  }
  assert.equal(await execute(), old);
  assert.equal(await execute(), recent);
  assert.equal(await queue.claim(8000), undefined);
  assert.equal((await rows('select attempt_count from task where id=$1', [future]))[0].attempt_count, 0);

  const [{ id: project }] = await rows("insert into project(owner_id,name,objective) values($1,'Plan','Check') returning id", [owner]);
  const thread = async worker => (await rows("insert into conversation(owner_id,agent_id,project_id,title) values($1,$2,$3,'Plan') returning id",
    [owner, worker, project]))[0].id;
  const conversationId = await thread(agent);
  const plan = { action: 'chain', id: randomUUID(), agent, conversationId,
    steps: [{ prompt: 'Check the totals', review: false }, { prompt: 'Draft a summary', review: true }] };
  const starts = await Promise.all([post(plan), post(plan)]);
  assert.equal(starts.filter(r => r.id === plan.id).length, 1);
  assert.ok(starts.includes('idempotencyConflict'));
  const task = await execute();
  const advanced = await Promise.all([advanceFlow(db, () => []), advanceFlow(db, () => [])]);
  assert.equal(advanced.filter(Boolean).length, 1);
  const [{ revision, status }] = await rows('select revision,status from work_chain where id=$1', [plan.id]);
  assert.equal(status, 'waiting');
  assert.equal(await queue.claim(8000), undefined);
  const reject = { action: 'decision', id: plan.id, task, revision, approve: false };
  assert.deepEqual(await post(reject), { id: plan.id });
  assert.equal(await post({ ...reject, approve: true }), 'revisionConflict');
  assert.equal((await rows('select id from task where conversation_id=$1', [conversationId])).length, 1);
  console.log('Locked owners, ageing, scheduled work, duplicate plan and rejection passed');

  const model = 'gpt-4.1-mini';
  const models = [{ id: model, efforts: [] }];
  const limits = { limit: 1, revision: 0, used: 0, reset: false };
  const cap = { ...limits, scope: 'project', id: project };
  await budgets(db, owner, owner, cap);
  const providers = [];
  for (const name of ['First', 'Second', 'Chat']) {
    const { id } = await workspaceRepository(db, owner).createAgent({ name, provider: 'openai', model, instructions: '' });
    providers.push(id);
    await budgets(db, owner, owner, { ...limits, scope: 'agent', id });
  }
  const chat = turnQueue(db);
  const chatId = await thread(providers[2]);
  await rows(`insert into conversation_turn(conversation_id,prompt,locale,provider,model)
    values($1,'Review','en','openai',$2)`, [chatId, model]);
  const turn = await chat.claim(15000, chatId);
  const claims = [];
  for (const agentId of providers.slice(0, 2)) {
    await rows(`insert into task(owner_id,request_id,agent_id,provider,model,instructions,locale,title,objective,project_id)
      values($1,gen_random_uuid(),$2,'openai',$3,'','en','Review','Check totals',$4)`, [owner, agentId, model, project]);
    const claim = await queue.claim(15000);
    assert.equal(claim.agentId, agentId);
    assert.ok(await queue.beginDispatch(claim));
    claims.push(claim);
  }
  const reservations = await Promise.all([chat.reserveModelRequest(turn, models), ...claims.map(c => queue.reserveModelRequest(c, models))]);
  assert.equal(reservations.filter(Boolean).length, 1);
  const usage = await budgets(db, owner, owner);
  assert.equal(usage.find(row => row.id === project).used, 1);
  const byAgent = providers.map(id => usage.find(row => row.id === id).used);
  assert.deepEqual(byAgent, [reservations[1], reservations[2], reservations[0]].map(Number));
  assert.deepEqual(await budgets(db, owner, owner, { ...cap, revision: 1, reset: true }), []);
  const reset = () => budgets(db, owner, owner, { ...cap, revision: 1, used: 1, reset: true, limit: null });
  assert.deepEqual((await Promise.all([reset(), reset()])).map(r => r.length).sort(), [0, 1]);
  await budgets(db, owner, owner, { ...limits, scope: 'agent', id: providers[2], revision: 1, used: byAgent[2], limit: 0 });
  assert.equal(await chat.reserveModelRequest(turn, models), false);
  assert.equal(await queue.reserveModelRequest(claims[byAgent[0] ? 1 : 0], models), true);
  console.log('Chat and two workers, one shared slot, stale and competing resets and zero cap passed');
}
