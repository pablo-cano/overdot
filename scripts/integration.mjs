import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { flowAction, parseAtlas } from '@overdot/core';
import { advanceFlow, atlasView, budgets, localArtifactStore, monitor, parallelWork, startFlow, taskRepository, workspaceRepository } from '@overdot/db/workspace';
import { executeTask } from '../apps/worker/src/task-worker.ts';
import { documentWorker } from '../apps/worker/src/document-work.ts';
import { reserveRequest } from '../packages/db/src/budgets.ts';
import { organizationAccess, organizationRepository } from '../packages/db/src/organizations.ts';
import { toolWorkRepository } from '../packages/db/src/tool-work.ts';
import { taskQueue } from '../packages/db/src/task-queue.ts';
import { checkResearch } from './research.mjs';
import { coordination } from './coordination.mjs';
import { withTestDatabase } from './test-database.mjs';

await checkResearch();
await withTestDatabase(async ({ db, root, rows, interruptConnections }) => {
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

  const [{ midnight }] = await rows("select (date_trunc('day',now() at time zone 'UTC') at time zone 'UTC') - interval '24 hours' midnight");
  for (const [start, end] of [[-60, 60], [-30, 0], [0, 30]]) {
    await rows(`with report as (
      insert into task(owner_id,request_id,agent_id,provider,instructions,locale,title,objective,state,attempt_count,created_at,finished_at)
      values($1,gen_random_uuid(),$2,'deterministic','','en','Review','Check','completed',1,
        $3::timestamptz+make_interval(secs=>$4),$3::timestamptz+make_interval(secs=>$5)) returning id,created_at,finished_at)
      insert into task_attempt(task_id,number,state,started_at,dispatched_at,checkpoint_at,finished_at,reply)
      select id,1,'completed',created_at,created_at,finished_at,finished_at,'Done' from report`, [owner, agent, midnight, start, end]);
  }
  const { week } = await monitor(db, owner, true, false);
  assert.equal(week.length, 7);
  const boundary = week.findIndex(day => day.day === midnight.toISOString().slice(0, 10));
  assert.deepEqual(week.slice(boundary - 1, boundary + 1).map(d => [d.done, d.peak]), [[0, 2], [3, 2]]);
  assert.ok((await monitor(db, other, true, false)).week.every(d => d.peak === 0 && d.done === 0));
  console.log('UTC midnight, equal boundaries, overlapping work and isolated peaks passed');
  const {sampleWorker}=await import('@overdot/db/queue');
  const instance=randomUUID();
  for(const active of [2,1])await sampleWorker(db,{instance,cpu:1,heap:23,rss:50,lag:null,active,capacity:3});
  assert.equal((await monitor(db,owner,true,true)).telemetry.workers[0].active,1);
  assert.equal((await monitor(db,owner,true,false)).telemetry,undefined);
  await rows("update worker_sample set observed_at=now()-interval '1 minute'");
  assert.equal((await monitor(db,owner,true,true)).telemetry.workers.length,0);

  const [{ id: independentAgent }] = await rows("insert into agent(owner_id,name) values ($1,'Independent') returning id", [owner]);
  const chain = randomUUID();
  const steps = [
    { prompt: 'Prepare evidence', review: false },
    { prompt: 'Draft a summary', executor: writer, review: false },
    { prompt: 'Review the original', executor: independentAgent, source: 1, independent: true, review: true },
  ];
  assert.deepEqual(await post({ action: 'chain', id: chain, agent, steps }), { id: chain });
  const first = await execute();
  assert.ok(await advanceFlow(db, () => []));
  const second = await execute();
  assert.ok(await advanceFlow(db, () => []));
  const snapshot = async () => (await rows('select revision,current_task as task,status from work_chain where id=$1', [chain]))[0];
  const waiting = await snapshot();
  assert.equal(waiting.task, second);
  assert.equal(waiting.status, 'waiting');
  assert.equal(await queue.claim(8000), undefined);
  const allow = { action: 'decision', id: chain, task: second, revision: waiting.revision, approve: true };
  assert.deepEqual(await post(allow), { id: chain });
  const interrupted = await queue.claim(8000);
  assert.equal(interrupted.agentId, independentAgent);
  await queue.settle(interrupted, 'tool_unavailable');
  assert.ok(await advanceFlow(db, () => []));
  const failed = await snapshot();
  assert.equal(failed.status, 'failed');
  const retry = { action: 'recover', id: chain, task: failed.task, revision: failed.revision, objective: 'Check the first result' };
  assert.equal(await post(retry, other), 'revisionConflict');
  const retries = await Promise.all([post(retry), post(retry)]);
  assert.equal(retries.filter(r => r.id === chain).length, 1);
  assert.equal(retries.filter(r => r === 'revisionConflict').length, 1);
  const restored = await snapshot();
  const history = await taskRepository(db, owner).find(restored.task);
  assert.equal(await taskRepository(db, other).find(restored.task), undefined);
  assert.equal(history.agentName, 'Independent');
  assert.equal(history.workflow[0].kind, 'recovered');
  assert.equal(history.workflow[0].source, first);
  const office = await taskRepository(db, owner).office({}, true);
  assert.equal(office.rows.find(r => r.id === restored.task).source, first);
  assert.equal(await execute(), restored.task);
  assert.ok(await advanceFlow(db, () => []));
  assert.equal((await snapshot()).status, 'done');
  assert.equal(await queue.claim(8000), undefined);
  console.log('Recovered independent review kept its selected input and executed once');
  for (const direction of ['', 'Obtain a signed receipt']) {
    const id = randomUUID();
    const otherwise = 'Request additional documentation';
    const prompt = 'Prepare the report';
    assert.deepEqual(await post({action:'chain',agent,id,steps:[
      steps[0],{prompt,when:'VALIDATED',otherwise,review:false},
      {prompt:'Review',review:false,expect:'@review',independent:true,executor:independentAgent},
    ]}),{id});
    await execute();
    if (direction) {
      const [run] = await rows('select revision,current_task as task from work_chain where id=$1',[id]);
      assert.deepEqual(await post({action:'supervise',id,...run,direction,held:false}),{id});
    }
    assert.ok(await advanceFlow(db,()=>[]));
    const task = await execute();
    assert.ok(await advanceFlow(db,()=>[]));
    const review = await queue.claim(8000);
    const {eventData} = await queue.prepare(review);
    const [actual] = await rows('select objective,reply from task join task_attempt on task.id=task_id where task.id=$1',[task]);
    assert.equal(actual.objective,direction || otherwise);
    assert.equal(eventData.verification.objective,actual.objective);
    assert.equal(eventData.verification.planned,prompt);
    assert.equal(eventData.verification.task,task);
    assert.equal(eventData.previousResult,actual.reply);
    assert.equal(eventData.verification.branch,'otherwise');
    assert.equal(eventData.verification.supervised,!!direction);
    await queue.settle(review,'tool_unavailable');
    assert.ok(await advanceFlow(db,()=>[]));
  }

  for(const verdict of ['correct','accept']){
    const id=randomUUID();
    const step={prompt:'Review evidence',review:false,expect:'@review',independent:true,executor:independentAgent};
    const command={action:'chain',agent,id,steps:[steps[0],step]};
    assert.equal(await post({...command,steps:[steps[0],{...step,executor:agent}]}),'invalid');
    assert.deepEqual(await post(command),{id});
    await execute();
    assert.ok(await advanceFlow(db,()=>[]));
    const review=await queue.claim(8000);
    assert.equal(review.agentId,independentAgent);
    const prepared=await queue.prepare(review);
    assert.equal(prepared.eventData.verification.objective,steps[0].prompt);
    assert.ok(await queue.beginDispatch(review));
    assert.ok(await queue.checkpoint(review,{reply:JSON.stringify({verdict,reason:'Page reviewed',evidence:['Page 2']}),wordCount:null}));
    assert.equal(await queue.settle(review),'completed');
    assert.ok(await advanceFlow(db,()=>[]));
    const [result]=await rows('select status from work_chain where id=$1',[id]);
    assert.equal(result.status,verdict==='accept'?'done':'failed');
  }
  console.log('Independent verdicts and refusal of self-review passed');
  async function replyWith(reply) {
    const current=await queue.claim(8000);
    assert.ok(current);
    await queue.prepare(current);
    assert.ok(await queue.beginDispatch(current));
    assert.ok(await queue.checkpoint(current,{reply,wordCount:null}));
    assert.equal(await queue.settle(current),'completed');
    await advanceFlow(db,()=>[]);
    return current.id;
  }
  for(const status of ['VALIDATED','NOT VALIDATED',null]){
    const id=randomUUID();
    const condition={mode:'and',rules:[
      {path:'status',type:'text',op:'equals',value:'VALIDATED'},
      {path:'amount',type:'number',op:'greaterThan',value:'0'},
    ]};
    const prompt='Prepare invoice',otherwise='Ask for missing documents';
    assert.deepEqual(await post({action:'chain',id,agent,steps:[steps[0],
      {condition,prompt,otherwise,review:true,executor:writer},
      {prompt:'Verify source',independent:true,expect:'@review',executor:independentAgent,review:false,source:1}
    ]}),{id});
    const first=await replyWith(JSON.stringify({status,amount:1090}));
    const [chain]=await rows('select status,revision from work_chain where id=$1',[id]);
    assert.equal(chain.status,status?'waiting':'stopped');
    if(!status)continue;
    assert.deepEqual(await post({action:'decision',id,revision:chain.revision,task:first,approve:true}),{id});
    const next=await replyWith('Reviewed');
    assert.equal((await rows('select objective from task where id=$1',[next]))[0].objective,status==='VALIDATED'?prompt:otherwise);
    const review=await replyWith(JSON.stringify({verdict:'accept',reason:'Verified',evidence:['Page 2']}));
    const [result]=await rows('select event_data from task where id=$1',[review]);
    assert.equal(result.event_data.verification.task,first);
    assert.equal(result.event_data.verification.objective,steps[0].prompt);
  }
  {
    const id=randomUUID();
    assert.deepEqual(await post({action:'chain',id,agent,steps:[steps[0],
      {prompt:'Verify complete source',independent:true,expect:'@review',executor:independentAgent,review:false}
    ]}),{id});
    const task=await replyWith('x'.repeat(4001));
    const [blocked]=await rows('select status,blocked,revision from work_chain where id=$1',[id]);
    assert.equal(blocked.blocked,true);
    assert.equal(blocked.status,'waiting');
    assert.equal(await queue.claim(8000),undefined);
    assert.deepEqual(await post({action:'decision',id,revision:blocked.revision,task,approve:false}),{id});
  }
  console.log('Typed branches, selected evidence and incomplete review denial passed');
  const group = {
    action: 'parallel', id: randomUUID(), objective: 'Review the report', project,
    branches: [{ agent, role: 'Benefits' }, { agent: writer, role: 'Risks' }],
  };
  assert.deepEqual(await post(group), { id: group.id });
  assert.equal(await post(group), 'idempotencyConflict');
  assert.equal((await parallelWork(db, other)).groups.length, 0);
  assert.equal(new Set(await Promise.all([execute(), execute()])).size, 2);
  const cards = await taskRepository(db, owner).board({ project });
  assert.equal(cards.length, 2);
  assert.ok(cards.every(card => card.lane === 'completed' && card.total === 2 && card.projectId === project));
  assert.equal((await taskRepository(db, owner).board({ project, agent }))[0].total, 1);
  assert.deepEqual(await taskRepository(db, other).board({ project }), []);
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
    if (kind === 'before' || kind === 'saved') {
      await interruptConnections(async () => {
        await assert.rejects(queue.renew(claim,8000));
        await assert.rejects(queue.claim(8000));
      });
    }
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


  await coordination({ db, rows, owner, other, queue, agent, post, execute });

  const { id: org } = await organizationRepository(db, owner).mutate({ action: 'create', name: 'Team' });
  assert.equal(await organizationAccess(db, other, org), undefined);
  const scope = (await organizationAccess(db, owner, org)).ownerId;
  await rows("insert into organization_member(organization_id,account_id,role) values ($1,$2,'admin')", [org, other]);
  const [{ id: reviewer }] = await workspaceRepository(db, scope).listAgents();
  const [{ id: connectionId }] = await rows(`insert into mcp_connection(owner_id,name,tools,discover_state)
    values ($1,'Review','["stage_review"]','ready') returning id`, [scope]);
  await rows("insert into agent_tool_grant(owner_id,agent_id,connection_id,tool) values ($1,$2,$3,'stage_review')", [scope, reviewer, connectionId]);
  const work = toolWorkRepository(db, scope);
  async function proposal() {
    const input = { agentId: reviewer, connectionId, tool: 'stage_review', parameters: { code: 'ALPHA' }, requestId: randomUUID() };
    const pending = await work.submit(input);
    assert.equal(pending.state, 'awaiting_approval');
    assert.deepEqual(await work.submit(input), pending);
    const [{ fingerprint }] = await rows('select fingerprint from tool_work where task_id=$1', [pending.id]);
    return [pending.id, fingerprint];
  }
  const action = await proposal();
  assert.equal(await toolWorkRepository(db, owner).decide(...action, true), 'notFound');
  assert.equal(await work.decide(...action, true), 'forbidden');
  assert.equal(await work.decide(action[0], 'changed', true, other), 'invalid');
  assert.equal(await work.decide(...action, true, other), 'saved');
  const current = await queue.claim(8000);
  assert.equal(current.id, action[0]);
  assert.equal((await queue.tool(current)).fingerprint, action[1]);
  assert.equal(await queue.beginDispatch(current), true);
  await rows("update organization_member set role='member' where organization_id=$1", [org]);
  assert.equal(await queue.admitTool(current, undefined, action[1]), 'tool_unavailable');
  assert.equal(await queue.tool(current), null);
  await queue.settle(current, 'tool_unavailable');
  assert.equal((await rows('select executed_at from tool_work where task_id=$1', [current.id]))[0].executed_at, null);
  const race = await proposal();
  assert.equal(await work.decide(...race, true, other), 'forbidden');
  const choose = approve => work.decide(...race, approve, owner);
  assert.deepEqual((await Promise.all([choose(true), choose(false)])).sort(), ['busy', 'saved']);
  const removed = await proposal();
  await rows('update task set initiator_id=$1 where id=$2', [other, removed[0]]);
  await rows('delete from organization_member where organization_id=$1', [org]);
  assert.equal(await work.decide(...removed, true, owner), 'forbidden');
  assert.equal(await work.decide(...removed, false, owner), 'saved');
  console.log('Approval isolation, revocation and concurrent decisions passed');

  const cap = { scope: 'project', id: project, limit: 1, revision: 0, used: 0, reset: false };
  assert.equal((await budgets(db, owner, owner, cap))[0].limit, 1);
  const requests = [agent, writer].map(agentId => db.transaction(tx =>
    reserveRequest(tx, { ownerId: owner, agentId, projectId: project })));
  assert.deepEqual((await Promise.all(requests)).sort(), [false, true]);
  assert.equal((await budgets(db, owner, owner)).find(r => r.id === project).used, 1);
  console.log('Integration checks passed');
});
