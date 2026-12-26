import { studioTools, caseLibrary, advanceFlow } from '@overdot/db/workspace';
import { executeTask } from '../apps/worker/src/task-worker.ts';
import { taskQueue } from '../packages/db/src/task-queue.ts';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { workspaceRepository, saveReview, fieldReviews, startFlow } from '@overdot/db/workspace';
import { withTestDatabase } from './test-database.mjs';

await withTestDatabase(async ({ db, root, rows }) => {
  const owner = randomUUID();
  const other = randomUUID();
  for (const id of [owner, other]) {
    await rows('insert into "user"(id,name,email) values($1,$2,$3)', [id, 'Example', id + '@example.test']);
    await workspaceRepository(db, id).ensure();
  }
  const [{ id: agent }] = await workspaceRepository(db, owner).listAgents();
  const project = randomUUID(),
    file = randomUUID(),
    digest = 'a'.repeat(64),
    reviewId = randomUUID();
  await rows("insert into project(id,owner_id,name,objective) values ($1,$2,'North','Check')", [project, owner]);
  await rows(
    `insert into artifact(id,owner_id,project_id,filename,format,origin,state,sha256,bytes)
      values ($1,$2,$3,'invoice.pdf','pdf','upload','ready',$4,900)`,
    [file, owner, project, digest],
  );
  await rows("insert into artifact_pdf(artifact_id,page_count,status,image_pages) values($1,1,'text',0)", [file]);
  await rows(
    "insert into artifact_pdf_page(artifact_id,number,text,image_only,ocr_language) values($1,1,'Total: 1090',false,'es')",
    [file],
  );
  const input = {
    id: reviewId,
    file,
    project,
    digest,
    page: 1,
    name: 'Invoice',
    fields: [{ label: 'Total', kind: 'amount', column: 1, minimum: '', checked: false, correction: '' }],
  };
  assert.equal(await saveReview(db, owner, input), undefined);
  input.fields[0].checked = true;
  assert.equal(await saveReview(db, other, input), undefined);
  assert.deepEqual(await saveReview(db, owner, input), { id: reviewId });
  assert.equal((await fieldReviews(db, other, { id: reviewId })).length, 0);
  const permit = (choice) => choice.provider === 'deterministic';
  const id = randomUUID();
  const chain = {
    id,
    action: 'chain',
    agent,
    reviewId,
    steps: [
      { prompt: 'Review invoice', review: false },
      { prompt: 'Check total', review: true },
    ],
  };
  assert.deepEqual(await startFlow(db, owner, chain, 'en', permit), { id });
  const [first] = await rows('select id,event_data from task where request_id=$1', [id]);
  assert.equal(first.event_data.fields[0].value, '1090');
  console.log('Isolated field review and explicit handoff passed');
  const queue = taskQueue(db);
  async function execute() {
    const claim = await queue.claim(8000);
    assert.ok(claim);
    assert.equal(claim.reviewConnection, null);
    await executeTask(queue, claim, new AbortController().signal, 8000);
    return claim.id;
  }
  assert.equal(await execute(), first.id);
  assert.ok(await advanceFlow(db, () => []));
  const snapshot = async (key) =>
    (await rows('select revision,current_task task,status from work_chain where id=$1', [key]))[0];
  const waiting = await snapshot(id);
  assert.equal(waiting.status, 'waiting');
  const decision = { action: 'decision', id, task: waiting.task, revision: waiting.revision, approve: true };
  assert.deepEqual(await startFlow(db, owner, decision, 'en', permit), { id });
  const checked = await execute();
  await advanceFlow(db, () => []);
  assert.equal((await snapshot(id)).status, 'done');
  const library = () => caseLibrary(db, owner);
  const source = (await library()).originals.find((o) => o.id === checked);
  const saved = {
    action: 'saveCase',
    id: randomUUID(),
    revision: 0,
    agent,
    project,
    sample: {
      category: 'Invoice',
      source: { lane: 'task', id: checked },
      prompt: source.prompt,
      expected: '1090 EUR',
      evidence: 'Invoice total corrected to 1090 EUR',
    },
  };
  const send = (form, actor = owner) => studioTools(db, actor, actor, form, 'en', permit);
  assert.equal(await send(saved, other), 'notFound');
  assert.deepEqual(await send(saved), {});
  assert.equal(await send(saved), 'revisionConflict');
  const run = {
    action: 'runCases',
    id: randomUUID(),
    agent,
    cases: [{ id: saved.id, revision: 1 }],
    confirm: true,
  };
  assert.deepEqual(await send(run), {});
  assert.equal(await send(run), 'idempotencyConflict');
  assert.equal((await library()).history[0].pass, null);
  await execute();
  assert.equal((await library()).history[0].pass, false);
  assert.deepEqual(await send({ ...saved, revision: 1 }), {});
  assert.equal(await send({ ...run, id: randomUUID() }), 'revisionConflict');
  assert.equal((await library()).records.length, 2);
  console.log('Human approval, corrected case, revision and isolated suite passed');
  const { setPolicy, projectPolicy, inspection } = await import('@overdot/db/workspace');
  const { referencesForRun } = await import('../packages/db/src/knowledge.ts');
  const note = randomUUID();
  await rows(
    "insert into knowledge_entry(id,owner_id,project_id,kind,title,body,source) values($1,$2,$3,'document','Invoice','Total 1090 EUR','Original')",
    [note, owner, project],
  );
  const policy = { project, version: 0, limit: 400, rules: [{ id: note, version: 1, mode: 'prefer' }] };
  assert.equal(await setPolicy(db, other, policy), false);
  assert.equal(await setPolicy(db, owner, policy), true);
  assert.equal(await setPolicy(db, owner, policy), false);
  assert.equal((await projectPolicy(db, owner, project)).policy.limit, 400);
  const scope = {
    ownerId: owner,
    agentId: agent,
    projectId: project,
    includeKnowledge: true,
    provider: 'openai',
    locale: 'en',
    prompt: 'invoice',
  };
  const refs = await referencesForRun(db, scope);
  assert.equal(refs[0].excerpt, 'Total 1090 EUR');
  assert.deepEqual(await referencesForRun(db, { ...scope, ownerId: other }), []);
  assert.equal(
    await setPolicy(db, owner, { ...policy, version: 1, rules: [{ id: note, version: 1, mode: 'exclude' }] }),
    true,
  );
  assert.deepEqual(await referencesForRun(db, scope), []);
  assert.equal((await inspection(db, owner, 'task', first.id))[0].requests, 0);
  assert.deepEqual(await inspection(db, other, 'task', first.id), []);
  console.log('Budgeted project memory and isolated inspector passed');
  const terminal = await snapshot(id);
  const fork = {
    action: 'fork',
    id: randomUUID(),
    original: id,
    step: 2,
    revision: terminal.revision,
    objective: 'Recheck total',
    input: 'USD',
    confirm: true,
  };
  const launch = (by, form = fork) => startFlow(db, by, form, 'en', permit);
  assert.equal(await launch(other), 'revisionConflict');
  assert.equal(await launch(owner, { ...fork, revision: 0 }), 'revisionConflict');
  const race = await Promise.all([launch(owner), launch(owner)]);
  assert.equal(race.filter((row) => row.id === fork.id).length, 1);
  assert.ok(race.includes('idempotencyConflict'));
  const [branch] = await rows('select history,replay_of,previous_prompt,current_task from work_chain where id=$1', [
    fork.id,
  ]);
  assert.deepEqual(branch.history, [first.id]);
  assert.equal(branch.replay_of, id);
  assert.equal(branch.previous_prompt, 'Check total');
  const [started] = await rows('select event_data,review_connection,catalog_connection from task where id=$1', [
    branch.current_task,
  ]);
  assert.equal(started.event_data.additionalInput, 'USD');
  assert.ok(started.event_data.sourceResult);
  assert.equal(started.review_connection, null);
  assert.equal(started.catalog_connection, null);
  await execute();
  await advanceFlow(db, () => []);
  assert.deepEqual(await snapshot(id), terminal);
  assert.equal((await snapshot(fork.id)).status, 'done');
  assert.equal(await queue.claim(8000), undefined);
  console.log('Concurrent replay kept the original and reused only a completed checkpoint');
  const { blueprintView } = await import('@overdot/db/workspace');
  const original = (await blueprintView(db, owner)).sources.find((r) => r.id === id);
  const definition = {
    name: 'Invoice',
    description: 'Check result',
    topic: 'documents',
    format: 'text',
    cap: 3,
    steps: original.plan.map((s, i) => ({
      role: 'Analyst',
      prompt: s.prompt + ' $input',
      independent: false,
      manual: false,
      review: i > 0,
      expect: '',
    })),
  };
  const template = randomUUID();
  const save = { action: 'saveBlueprint', definition, id: template, revision: 0, source: id };
  assert.equal(await launch(other, save), 'revisionConflict');
  assert.deepEqual(await launch(owner, save), { id: template });
  assert.equal(await queue.claim(8000), undefined);
  const nextRun = {
    action: 'useBlueprint',
    template,
    revision: 1,
    agents: [agent, agent],
    input: 'December',
    id: randomUUID(),
    confirm: true,
  };
  assert.equal(await launch(other, nextRun), 'revisionConflict');
  assert.deepEqual(await launch(owner, nextRun), { id: nextRun.id });
  const nextTask = await execute();
  assert.match((await rows('select objective from task where id=$1', [nextTask]))[0].objective, /December/);
  await advanceFlow(db, () => []);
  const pause = await snapshot(nextRun.id);
  assert.equal(pause.status, 'waiting');
  assert.equal(await queue.claim(8000), undefined);
  const approval = {
    action: 'decision',
    id: nextRun.id,
    task: pause.task,
    revision: pause.revision,
    approve: true,
  };
  assert.deepEqual(await launch(owner, approval), { id: nextRun.id });
  await execute();
  await advanceFlow(db, () => []);
  assert.equal((await snapshot(nextRun.id)).status, 'done');
  console.log('Blueprint reused a completed plan with new data and a new approval');
});
