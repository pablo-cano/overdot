import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { OverdotClient } from '../packages/sdk/src/index.ts';
const id = randomUUID();
const setup = () => ({ apiKey: randomUUID(), baseUrl: 'http://127.0.0.1', concurrency: 1 });
test('recover a lost response and respect retry after', async (t) => {
  const keys = [];
  const client = new OverdotClient(setup());
  const start = Date.now();
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    keys.push(init.headers['idempotency-key']);
    if (keys.length === 1) return new Response('{}', { status: 429, headers: { 'retry-after': '1' } });
    if (keys.length === 2) throw new TypeError('connection closed');
    return Response.json({ id });
  });
  assert.equal((await client.tasks.create({ agentId: id, objective: 'Count' })).id, id);
  assert.equal(keys.length, 3);
  assert.equal(new Set(keys).size, 1);
  assert.ok(Date.now() - start >= 1000);
});
test('credential queue prioritizes writes and cancels pending reads', async (t) => {
  const config = setup(),
    a = new OverdotClient(config),
    b = new OverdotClient(config);
  const order = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    order.push(init.method);
    await delay(50);
    return Response.json(init.method === 'GET' ? { id, state: 'completed' } : { id });
  });
  await Promise.all([
    a.tasks.get(id),
    b.tasks.get(id),
    a.tasks.cancel(id),
    assert.rejects(b.tasks.get(id, { timeoutMs: 10 })),
  ]);
  assert.deepEqual(order, ['GET', 'POST', 'GET']);
});
test('reconnect with cursor and fall back to status reads', async (t) => {
  let n = 0;
  const cursor = 'a'.repeat(64);
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    n++;
    if (n === 1)
      return new Response(
        'id: ' + cursor + '\nevent: status\ndata: ' + JSON.stringify({ id, state: 'running' }) + '\n\n',
        { headers: { 'content-type': 'text/event-stream' } },
      );
    if (n === 2) assert.equal(init.headers['last-event-id'], cursor);
    return Response.json({ id, state: 'completed' });
  });
  const states = [];
  for await (const e of new OverdotClient(setup()).tasks.watch(id)) states.push(e.data.state);
  assert.deepEqual(states, ['running', 'completed']);
  assert.equal(n, 3);
});
