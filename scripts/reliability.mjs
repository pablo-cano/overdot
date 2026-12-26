import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { ProviderFailure } from '@overdot/agents';
import { studioTool } from '@overdot/core';
import { localArtifactStore, workspaceRepository } from '@overdot/db/workspace';
import { executeTask } from '../apps/worker/src/task-worker.ts';
import { resilientRuntime } from '../apps/worker/src/runtime.ts';
import { artifactRepository } from '../packages/db/src/artifacts.ts';
import { organizationAccess, organizationRepository } from '../packages/db/src/organizations.ts';
import { studioRepository } from '../packages/db/src/studio.ts';
import { reviewEffect, effectQueue } from '../packages/db/src/mcp-effects.ts';
import { studioTools, toolView } from '../packages/db/src/studio-tools.ts';
import { turnQueue } from '../packages/db/src/queue.ts';
import { taskQueue } from '../packages/db/src/task-queue.ts';
import { enqueueTask } from '../packages/db/src/tasks.ts';
import { withTestDatabase } from './test-database.mjs';

await withTestDatabase(async ({ db, root, rows }) => {
  const owner = randomUUID();
  const other = randomUUID();
  for (const id of [owner, other]) {
    await rows('insert into "user"(id,name,email) values($1,$2,$3)', [id, 'Example', id + '@example.test']);
    await workspaceRepository(db, id).ensure();
  }
  const [{ id: agent }] = await workspaceRepository(db, owner).listAgents();
  const [{ id: skill }] = await rows('insert into workspace_skill(owner_id) values ($1) returning id',[owner]);
  await rows(`insert into skill_revision(owner_id,skill_id,revision,name,instructions)
    values($1,$2,1,'Review','Read carefully'),($1,$2,2,'Review','Check carefully')`,[owner,skill]);
  const queue = taskQueue(db);
  const signal = new AbortController().signal;
  const permit = choice => choice.provider === 'deterministic';
  const read = 'read_catalog:ALPHA';
  const stage = 'stage_review:BETA';
  const trial = (prompt, calls, more) => studioTools(db,owner,owner,studioTool.parse({
    action:'trial',id:randomUUID(),skill,agent,revision:2,prompt,
    expected:'@trial ' + JSON.stringify({calls,ordered:true}),more,confirm:true,
  }),'en',permit);
  assert.equal(await trial(read,[read],[{prompt:read,expected:'@trial {"calls":["missing:ALPHA"]}'}]),'trialUnavailable');
  assert.equal((await rows('select id from task')).length,0);
  for (const [prompt, expected, actual, pass] of [
    [read,[read],[read],true], ['None',[read],[],false], ['None',[],[],true],
    [read+' '+read,[read],[read,read],false], [read+' '+stage,[read],[read,stage],false],
    [stage+' '+read,[read,stage],[stage,read],false],
  ]) {
    assert.deepEqual(await trial(prompt,expected),{});
    const claims = await Promise.all([queue.claim(8000),queue.claim(8000)]);
    for (const claim of claims) {
      assert.equal(claim.catalogConnection,null);
      assert.equal(claim.reviewConnection,null);
      await executeTask(queue,claim,signal,8000);
    }
    const pair = (await toolView(db,owner)).trials.filter(t => claims.some(c=>c.id===t.task));
    assert.deepEqual(pair.map(t=>t.revision),[1,2]);
    for (const row of pair) {
      assert.equal(row.state,'completed');
      assert.equal(row.pass,pass);
      assert.equal(row.simulation,1);
      assert.ok(row.observed.endsWith(JSON.stringify(actual)));
    }
  }
  assert.deepEqual(await rows('select task_id from tool_work'),[]);
  assert.deepEqual(await rows('select id from mcp_effect'),[]);
  console.log('Paired simulations, observed traces and unavailable suite preflight passed');

  const [{ id: projectId }] = await rows("insert into project(owner_id,name,objective) values ($1,'Test','Read') returning id",[owner]);
  const files = artifactRepository(db,owner,localArtifactStore(root));
  const text = 'Balance due\n' + 'Detail\n'.repeat(300) + 'Balance due 72 EUR';
  const file = await files.create({origin:'upload',projectId},{
    filename:'invoice.pdf',format:'pdf',bytes:Buffer.from('Synthetic'),excerpt:null,
    pdf:{status:'text',pageCount:1,pages:[{number:1,text,imageOnly:false}]},
  });
  assert.ok(file.id);
  const task = await db.transaction(tx=>enqueueTask(tx,owner,{
    agentId:agent, requestId:randomUUID(), locale:'en', objective:'Balance due',
    attachmentIds:[file.id],project:{projectId,includeKnowledge:false},
  },permit));
  assert.ok(task.id);
  const claim = await queue.claim(8000);
  const prepared = await queue.prepare(claim);
  const subject = {lane:'task',id:task.id,number:claim.number};
  const evidence = await files.evidence(file.id,subject);
  assert.equal(evidence.excerpts.map(f=>'[p. 1] '+f.text).join('\n[…]\n'),prepared.attachments[0].excerpt);
  assert.equal(await artifactRepository(db,other).evidence(file.id,subject),undefined);
  assert.equal(await files.evidence(file.id,{...subject,number:2}),undefined);
  const [{ id: conversation }] = await rows("insert into conversation(owner_id,agent_id,project_id,title) values($1,$2,$3,'Example') returning id",[owner,agent,projectId]);
  await rows("insert into conversation_turn(conversation_id,locale,prompt,attachment_ids) values($1,'en','Balance due',$2)",[conversation,JSON.stringify([file.id])]);
  const chat = turnQueue(db);
  const turn = await chat.claim(8000,conversation);
  await chat.attachments(turn);
  assert.deepEqual(await files.evidence(file.id,{lane:'turn',id:turn.id}),evidence);
  const [{ id: second }] = await rows("insert into project(owner_id,name,objective) values ($1,'Other','Read') returning id",[owner]);
  await rows('update artifact set project_id=$2 where id=$1',[file.id,second]);
  assert.equal(await files.evidence(file.id,subject),undefined);
  assert.equal(await files.evidence(file.id,{lane:'turn',id:turn.id}),undefined);
  await rows('update artifact set project_id=$2 where id=$1',[file.id,projectId]);
  await rows("update artifact_pdf_page set text='Different OCR' where artifact_id=$1",[file.id]);
  assert.equal(await files.evidence(file.id,subject),undefined);
  await files.remove(file.id);
  assert.equal(await files.evidence(file.id,subject),undefined);
  console.log('Saved ranges, ownership, attempt, stale extraction and removal passed');

  const connector = randomUUID();
  const discovered = [{name:'send',writable:true,fingerprint:'sample'}];
  await rows(`insert into studio_connector(owner_id,id,name,profile,latitude,longitude,manual,enabled,state,discovered)
    values($1,$2,'Example','manual-url',0,0,'{"auth":"none"}',true,'ready',$3)`,[owner,connector,JSON.stringify(discovered)]);
  const request = () => ({action:'stage',connector,tool:'send',parameters:'{}',revision:1,id:randomUUID()});
  const review = action => reviewEffect(db,owner,owner,action);
  const workers = [effectQueue(db),effectQueue(db)];
  let sent = 0;
  for (const confirmed of [true,false]) {
    const { id } = await review(request());
    assert.ok(id);
    assert.equal((await review({action:'approve',id})).state,'approved');
    const claims = await Promise.all(workers.map(worker=>worker.claim()));
    assert.equal(claims.filter(Boolean).length,1);
    const worker = workers[claims.findIndex(Boolean)];
    assert.ok(await worker.valid(id));
    const before = sent;
    const runtime = resilientRuntime({id,ownerId:owner,provider:'openai',model:'first',secondaryModel:'second'},
      () => async function* (input) {
        await input.readConnection();
        throw new ProviderFailure('provider_rate_limit');
      }, async () => assert.fail('cannot switch providers after a tool callback'));
    const run = runtime({readConnection: async () => {
      sent++;
      if (confirmed) await worker.settle(id,'Confirmed');
      return {reading:'Confirmed'};
    }},signal);
    await assert.rejects(run.next(),ProviderFailure);
    await rows("update mcp_effect set created_at=now()-interval '20 minutes', updated_at=now()-interval '2 minutes' where id=$1",[id]);
    assert.deepEqual(await Promise.all(workers.map(w=>w.claim())),[undefined,undefined]);
    await worker.settle(id,'Late');
    const result = await review({action:'view',id});
    assert.equal(sent,before+1);
    assert.equal(result.state,confirmed?'done':'uncertain');
    assert.equal(result.reading,confirmed?'Confirmed':null);
    if (!confirmed) {
      assert.equal(await review(request()),false);
      assert.equal(await reviewEffect(db,owner,other,{action:'reconcile',id}),false);
      assert.equal((await review({action:'reconcile',id})).reconciled,true);
      assert.equal((await review(request())).state,'review');
    }
  }
  console.log('Concurrent claims, provider interruption, confirmed result and required reconciliation passed');

  const { id: org } = await organizationRepository(db, owner).mutate({ action: 'create', name: 'Team' });
  const scope = (await organizationAccess(db, owner, org)).ownerId;
  const target = randomUUID();
  await rows(`insert into studio_connector(owner_id,id,name,profile,latitude,longitude,manual,enabled,state,discovered)
    values($1,$2,'Team','manual-url',0,0,'{"auth":"none"}',true,'ready',$3)`,[scope,target,JSON.stringify(discovered)]);
  const manage = (actor,action) => reviewEffect(db,scope,actor,action);
  const latest = {action:'latest',connector:target};
  for (const remove of [false,true]) {
    await rows(`insert into organization_member(organization_id,account_id,role) values ($1,$2,'admin')
      on conflict (organization_id,account_id) do update set role='admin'`, [org,other]);
    const { id } = await manage(other,{...request(),connector:target});
    const resolve = {action:'reconcile',id};
    assert.equal(await manage(owner,{action:'approve',id}),false);
    assert.equal(await manage(owner,{action:'dismiss',id}),false);
    assert.equal(await manage(owner,resolve),false);
    assert.equal((await manage(other,{action:'approve',id})).state,'approved');
    assert.equal((await workers[0].claim()).id,id);
    assert.equal(await manage(owner,resolve),false);
    await rows("update mcp_effect set updated_at=now()-interval '2 minutes' where id=$1",[id]);
    assert.equal(await workers[1].claim(),undefined);
    assert.equal(await manage(owner,latest),null);
    assert.equal(await manage(owner,resolve),false);
    await rows(remove ? 'delete from organization_member where organization_id=$1' :
      "update organization_member set role='member' where organization_id=$1",[org]);
    assert.equal(await manage(other,resolve),false);
    assert.equal(await review(resolve),false);
    assert.equal(await manage(owner,{action:'view',id}),null);
    assert.equal((await manage(owner,latest)).id,id);
    assert.equal(await manage(owner,{...request(),connector:target}),false);
    const decisions = await Promise.all(workers.map(()=>manage(owner,resolve)));
    assert.equal(decisions.filter(result=>result?.reconciled).length,1);
    await workers[0].settle(id,'Late');
    assert.deepEqual(await rows('select actor,reconciled_by,state,reading from mcp_effect where id=$1',[id]),
      [{actor:other,reconciled_by:owner,state:'uncertain',reading:null}]);
    assert.deepEqual(await Promise.all(workers.map(w=>w.claim())),[undefined,undefined]);
  }
  console.log('Manager demotion, removal and competing reconciliation passed');

  const store = studioRepository(db,owner);
  const change = action => store.change(owner,action,'en');
  const skillData = {name:'Compare',instructions:'Compare the two dates.'};
  const recipe = {kind:'pack',name:'Dates',description:'',appearance:null,instructions:'Check dates.',skills:[skillData]};
  for (const skills of [[],[skillData,skillData]]) assert.equal(await change({action:'publish',recipe:{...recipe,skills}}),'invalid');
  const {id:series} = await change({action:'publish',recipe});
  const install = {action:'install',series,revision:1,requestId:randomUUID()};
  const [copy,replay] = await Promise.all([change(install),change(install)]);
  assert.ok(copy.id);
  assert.deepEqual(copy,replay);
  assert.equal(await store.change(other,install,'en'),'forbidden');
  const update = {action:'publish',previous:{series,revision:1},recipe:{...recipe,name:'New dates'}};
  assert.deepEqual(await change(update),{id:series});
  assert.equal(await change(update),'revisionConflict');
  assert.equal(await change({...install,revision:2}),'idempotencyConflict');
  const next = await change({...install,revision:2,requestId:randomUUID()});
  assert.ok(next.id && next.id!==copy.id);
  assert.deepEqual(await rows(`select a.name,s.position from agent a join agent_skill s on s.agent_id=a.id
    where a.id=any($1) order by a.name`,[[copy.id,next.id]]),[{name:'Dates',position:0},{name:'New dates',position:0}]);
  const standalone = await change({action:'publish',recipe:{...skillData,kind:'skill'}});
  const saved = await change({...install,series:standalone.id,requestId:randomUUID()});
  assert.deepEqual(await rows('select name from skill_revision where skill_id=$1',[saved.id]),[{name:skillData.name}]);
  console.log('Pack dependencies, install replay, revision conflicts and standalone skills passed');
});
