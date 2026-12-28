import { createRequire } from 'node:module';
import { once } from 'node:events';
import { artifactRepository } from '../packages/db/src/artifacts.ts';
import { localArtifactStore, modelRecords } from '@overdot/db/workspace';
import { inspectPdf } from '../packages/documents/src/pdf-ingestion.ts';

import { studioTools, caseLibrary, advanceFlow } from '@overdot/db/workspace';
import { executeTask } from '../apps/worker/src/task-worker.ts';
import { taskQueue } from '../packages/db/src/task-queue.ts';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { workspaceRepository, saveReview, fieldReviews, startFlow } from '@overdot/db/workspace';
import { withTestDatabase } from './test-database.mjs';

const inspector = process.env.OVERDOT_QPDF_BINARY;
await withTestDatabase(async ({ db, root, rows }) => {
  const owner = randomUUID();
  const other = randomUUID();
  for (const id of [owner, other]) {
    await rows('insert into "user"(id,name,email) values($1,$2,$3)', [id, 'Example', id + '@example.test']);
    await workspaceRepository(db, id).ensure();
  }
  const [{ id: agent }] = await workspaceRepository(db, owner).listAgents();
  const {practiceView,practice}=await import('@overdot/db/workspace');
  const change=form=>practice(db,owner,owner,form);
  const preference=async()=> (await practiceView(db,owner)).rules[0];
  const decide=async (decision='accept')=>{
    const {id,stamp}=await preference();
    assert.equal(await change({action:'resolve',decision,id,stamp}),null);
  };
  for (const value of ['Use ISO dates','Use full month names']){
    assert.equal(await change({action:'propose',title:'Date format',value,agent}),null);
    await decide();
  }
  const rule=await preference();
  assert.equal(rule.history[0].body,'Use ISO dates');
  const restore={action:'restoreRule',version:1,id:rule.id,stamp:rule.stamp};
  assert.equal(await practice(db,owner,other,restore),'forbidden');
  assert.equal(await practice(db,other,other,restore),'revisionConflict');
  assert.equal(await change(restore),null);
  assert.equal(await change(restore),'revisionConflict');
  assert.equal((await preference()).body,'Use full month names');
  await decide();
  assert.equal((await preference()).body,'Use ISO dates');
  assert.equal((await preference()).version,3);
  await decide('forget');
  assert.equal((await rows('select * from rule_history where rule_id=$1',[rule.id])).length,0);
  console.log('Memory review, stale restore, owner isolation, new revision and revocation passed');
  const project = randomUUID(),
    reviewId = randomUUID();
  await rows("insert into project(id,owner_id,name,objective) values ($1,$2,'North','Check')", [project, owner]);
  const PDF = createRequire(new URL('../packages/documents/package.json', import.meta.url))('pdfkit');
  const doc = new PDF(),
    parts = [];
  doc.on('data', (part) => parts.push(part));
  doc.text('Total: 1090').text('Total: 109O');
  doc.end();
  await once(doc, 'end');
  const bytes = Buffer.concat(parts);
  if (inspector) process.env.OVERDOT_QPDF_BINARY = inspector;
  const pdf = await inspectPdf(bytes);
  assert.match(pdf?.pages?.[0]?.text, /109O/);
  const { id: file, sha256: digest } = await artifactRepository(db, owner, localArtifactStore(root)).create(
    { origin: 'upload', projectId: project },
    { filename: 'invoice.pdf', format: 'pdf', bytes, excerpt: null, pdf },
  );
  assert.ok(digest);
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
  assert.equal(await saveReview(db, owner, input), undefined);
  input.fields[0].correction = '1090';
  assert.equal(await saveReview(db, other, input), undefined);
  assert.deepEqual(await saveReview(db, owner, input), { id: reviewId });
  assert.equal((await fieldReviews(db, other, { id: reviewId })).length, 0);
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
  const permit = (choice) => choice.provider === 'deterministic';
  const id = randomUUID();
  const chain = {
    id,
    action: 'chain',
    agent,
    reviewId,
    steps: [
      { prompt: 'Review invoice against ' + refs[0].excerpt, review: false },
      { prompt: 'Check total', review: true },
    ],
  };
  assert.deepEqual(await startFlow(db, owner, chain, 'en', permit), { id });
  assert.equal(
    await startFlow(db, owner, { ...chain, id: randomUUID(), includeKnowledge: true }, 'en', permit),
    'invalid',
  );
  const [first] = await rows('select id,event_data from task where request_id=$1', [id]);
  assert.equal(first.event_data.fields[0].value, '1090');
  assert.equal(first.event_data.fields[0].state, 'corrected');
  console.log('Isolated field review and explicit handoff passed');
  const queue = taskQueue(db);
  async function execute(resolve) {
    const claim = await queue.claim(8000);
    assert.ok(claim);
    assert.equal(claim.reviewConnection, null);
    await executeTask(queue, claim, new AbortController().signal, 8000, resolve);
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
  console.log('Human approval, corrected case, revision and isolated suite passed');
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
      alternative:i?'Review original $input without the unavailable tool':undefined,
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
  assert.deepEqual(await launch(owner,{action:'archiveBlueprint',id:template,revision:1}),{id:template});
  assert.equal(await launch(owner,{...nextRun,id:randomUUID()}),'revisionConflict');
  assert.equal(await queue.claim(8000), undefined);
  const approval = {
    action: 'decision',
    id: nextRun.id,
    task: pause.task,
    revision: pause.revision,
    approve: true,
  };
  assert.deepEqual(await launch(owner, approval), { id: nextRun.id });
  const blocked=await queue.claim(8000);
  assert.equal(await queue.settle(blocked,'tool_unavailable'),'failed');
  assert.ok(await advanceFlow(db,()=>[]));
  const resumed=await snapshot(nextRun.id);
  assert.equal(resumed.status,'running');
  const [reused]=await rows(`select (a.event_data-'execution')=(b.event_data-'execution') same,b.event_data->'execution'->>'recovery' recovery,b.objective from task a,task b where a.id=$1 and b.id=$2`,[blocked.id,resumed.task]);
  assert.ok(reused.same);
  assert.equal(reused.recovery,'alternative');
  assert.match(reused.objective,/original December/);
  await execute();
  await advanceFlow(db, () => []);
  assert.equal((await snapshot(nextRun.id)).status, 'done');
  await rows(
    "update agent set instructions='Report amount and currency',profile_revision=profile_revision+1 where id=$1",
    [agent],
  );
  assert.deepEqual(await send({ ...run, id: randomUUID() }), {});
  await execute(
    async () =>
      async function* () {
        yield { type: 'text', delta: '1090 EUR' };
      },
  );
  const [later, prior] = (await library()).history;
  assert.equal(later.change, 'improved');
  assert.equal(later.profile, prior.profile + 1);
  assert.equal((await modelRecords(db, owner)).length, 2);
  assert.deepEqual(await send({ ...saved, revision: 1 }), {});
  assert.equal(await send({ ...run, id: randomUUID() }), 'revisionConflict');
  assert.equal((await library()).records.length, 2);
  console.log('Blueprint reused a completed plan with new data and a new approval');
  const batch={...run,id:randomUUID(),cases:[],parallelism:1,requestCap:5};
  for(let i=0;i<5;i++){
    const id=randomUUID();
    assert.deepEqual(await send({...saved,id,sample:{...saved.sample,expected:'@exact confirmed'}}),{});
    batch.cases.push({id,revision:1});
  }
  assert.deepEqual(await send(batch),{});
  const claims=(await Promise.all([queue.claim(8000),queue.claim(8000)])).filter(Boolean);
  assert.equal(claims.length,1);
  await executeTask(queue,claims[0],new AbortController().signal,8000);
  for(let i=0;i<4;i++)await execute(async()=>async function*(){yield {type:'text',delta:'confirmed'}});
  const results=(await library()).history.filter(r=>r.suite===batch.id);
  assert.equal(results.length,5);
  assert.equal(results.filter(r=>r.pass).length,4);
  console.log('Five pinned evaluation cases respected a single slot');
  const repairId=randomUUID();
  assert.deepEqual(await launch(owner,{action:'chain',agent,id:repairId,steps:[
    {prompt:'Read invoice',review:false},{prompt:'Report amount',expect:'@exact 17',review:false}
  ]}),{id:repairId});
  const kept=await execute();
  await advanceFlow(db,()=>[]);
  await execute();
  await advanceFlow(db,()=>[]);
  const broken=await snapshot(repairId);
  assert.equal(broken.status,'failed');
  const repair={action:'recover',id:repairId,task:broken.task,revision:broken.revision,objective:'Return just the number'};
  assert.deepEqual(await launch(owner,repair),{id:repairId});
  assert.equal(await launch(owner,repair),'revisionConflict');
  assert.deepEqual((await rows('select history from work_chain where id=$1',[repairId]))[0].history,[kept]);
  await execute(async()=>async function*(){yield {type:'text',delta:'17'}});
  await advanceFlow(db,()=>[]);
  assert.equal((await snapshot(repairId)).status,'done');
  console.log('Manual repair after a local count preserved the first step');
  const {buildProcess}=await import('@overdot/core');
  const spec=buildProcess({name:'Tax',topic:'software',goal:'Check the price',target:'121',
    roles:['Calculate','Review','Report'],inspect:'Read',confirm:'Explain',repair:'Propose repair',report:'Summarize'});
  const factory=randomUUID();
  assert.deepEqual(await launch(owner,{action:'saveBlueprint',definition:spec,id:factory,revision:0}),{id:factory});
  for(const [sample,path] of [['{"result":79}','otherwise'],['{"result":121}','primary'],['{}',null]]){
    const run=randomUUID();
    assert.deepEqual(await launch(owner,{...nextRun,template:factory,agents:[agent,agent,agent],input:'total(100,21)',id:run}),{id:run});
    await execute(async()=>async function*(){yield {type:'text',delta:sample}});
    await advanceFlow(db,()=>[]);
    const check=await snapshot(run);
    assert.equal(check.status,path?'waiting':'failed');
    assert.equal(await queue.claim(8000),undefined);
    if(!path)continue;
    const approve=s=>({action:'decision',id:run,task:s.task,revision:s.revision,approve:true});
    assert.deepEqual(await launch(owner,approve(check)),{id:run});
    assert.equal(await launch(owner,approve(check)),'revisionConflict');
    const current=await execute(async()=>async function*(){yield {type:'text',delta:'Review result'}});
    const [task]=await rows('select objective,event_data from task where id=$1',[current]);
    assert.match(task.objective,path==='otherwise'?/Propose repair/:/Explain/);
    assert.match(task.objective,/total\(100,21\)/);
    assert.equal(task.event_data.execution.branch,path);
    await advanceFlow(db,()=>[]);
    const report=await snapshot(run);
    assert.equal(report.status,'waiting');
    assert.equal(await queue.claim(8000),undefined);
    assert.deepEqual(await launch(owner,approve(report)),{id:run});
    await execute(async()=>async function*(){yield {type:'text',delta:'Proposed only'}});
    await advanceFlow(db,()=>[]);
    const status=(await blueprintView(db,owner)).runs.find(r=>r.id===run);
    assert.equal(status.status,'done');
    assert.equal(status.trail[1].branch,path);
    assert.ok(!(await blueprintView(db,other)).runs.some(r=>r.id===run));
  }
  console.log('Factory handoff, two approval points, malformed result and scoped trail passed');
  const {routeText}=await import('../packages/db/src/routing.ts');
  const {policies}=await import('@overdot/db/workspace');
  const primary='gpt-5.4-mini',candidate='gpt-5.4-nano';
  const route=permit=>db.transaction(tx=>routeText(tx,owner,agent,project,'en',{provider:'openai',model:primary,instructions:'test',skills:[]},permit));
  assert.equal(await route(()=>true),undefined);
  assert.ok(await policies(db,owner,owner,{scope:'agent',target:agent,revision:0,limits:{routing:{mode:'quality',candidate}}}));
  assert.equal(await route(()=>false),undefined);
  for(let i=0;i<3;i++){
    const caseId=randomUUID();
    await rows('insert into learning_case(owner_id,id,revision,agent_id,project_id,sample) values($1,$2,1,$3,$4,$5)',[owner,caseId,agent,project,{expected:'confirmed'}]);
    for(const model of [primary,candidate]){
      const [{id:task}]=await rows(`insert into task(owner_id,request_id,agent_id,project_id,provider,model,instructions,locale,title,objective,state,attempt_count,finished_at)
        values($1,gen_random_uuid(),$2,$3,'openai',$4,'test','en','Fixture','Check','completed',1,now()) returning id`,[owner,agent,project,model]);
      await rows(`insert into task_attempt(task_id,number,state,started_at,dispatched_at,checkpoint_at,finished_at,model_requests,reply)
        values($1,1,'completed',now(),now(),now(),now(),1,$2)`,[task,model===primary?'missing':'confirmed']);
      await rows('insert into case_execution values($1,$2,1,$3,$4,1)',[owner,caseId,randomUUID(),task]);
    }
    assert.equal((await route(()=>true)).model,i===2?candidate:primary);
  }
  assert.equal(await route(()=>false),undefined);
  console.log('Scoped model selection on synthetic pairs passed');
  const {captureRule}=await import('../packages/db/src/practice.ts');
  assert.equal(await change({action:'settings',enabled:true}),null);
  const signals=(threshold,enabled=true)=>launch(owner,{action:'signals',id:randomUUID(),threshold,enabled});
  await signals(3);
  for(const amount of ['1090 EUR','1090 EUR']){
    const [{id}]=await rows(`insert into task(owner_id,request_id,agent_id,provider,instructions,locale,title,objective,state,attempt_count,finished_at)
      values($1,gen_random_uuid(),$2,'deterministic','','en','Bill','Read total','completed',1,now()) returning id`,[owner,agent]);
    await db.transaction(tx=>captureRule(tx,id,'task','Invoice total: '+amount));
    await db.transaction(tx=>captureRule(tx,id,'task','Invoice total: '+amount));
  }
  assert.equal((await library()).patterns.length,0);
  await signals(2);
  const [pattern]=(await library()).patterns;
  assert.equal(pattern.hits,2);
  assert.equal(pattern.expected,'1090 EUR');
  assert.equal((await caseLibrary(db,other)).patterns.length,0);
  await signals(2,false);
  assert.equal((await library()).patterns.length,0);
  console.log('Two distinct invoice corrections, opt-in and threshold passed');
});
