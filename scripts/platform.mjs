import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import { withTestDatabase } from './test-database.mjs';
import { organizationRepository, workspaceRepository, startFlow, flowView, advanceFlow, policies } from '@overdot/db/workspace';
import {taskQueue} from '../packages/db/src/task-queue.ts';
import {executeTask} from '../apps/worker/src/task-worker.ts';
await withTestDatabase(async ({db,rows,root,url})=>{
 const [actor,other,reviewer,third]=Array.from({length:4},()=>uuid());
 for(const user of [actor,other,reviewer,third]){
  await rows('insert into "user"(id,name,email) values($1,$2,$3)',[user,'User',user+'@example.test']);
  await workspaceRepository(db,user).ensure();
 }
 const {id:org}=await organizationRepository(db,actor).mutate({action:'create',name:'Shared'});
 const owner='org_'+org;
 for(const member of [reviewer,third])await rows("insert into organization_member(organization_id,account_id,role) values($1,$2,'admin')",[org,member]);
 const [{id:agent}]=await workspaceRepository(db,owner).listAgents();
 const permit=m=>m.provider==='deterministic';
 const run=(command,person=actor)=>startFlow(db,owner,command,'en',permit,person);
 const id=uuid(),plan={action:'chain',agent,id,quorum:2,steps:[{prompt:'Review an invoice',review:false},{prompt:'Check total',review:false}]};
 assert.equal(await run(plan,other),'forbidden');
 assert.equal(await policies(db,owner,other),undefined);
 const rule={scope:'workspace',target:'workspace',revision:0,limits:{slots:1,requests:1,minutes:3,tools:1,retries:0,children:0}};
 assert.ok(await policies(db,owner,actor,rule));assert.equal(await policies(db,owner,actor,rule),undefined);
 assert.deepEqual(await run(plan),{id});
 assert.equal(await run(plan),'idempotencyConflict');
 const queue=taskQueue(db);
 async function execute(){
  const claim=await queue.claim(10000);assert.ok(claim);
  await executeTask(queue,claim,new AbortController().signal,10000);
  await advanceFlow(db,()=>[]);
  return claim;
 }
 const task=await execute();assert.equal(task.initiatorId,actor);assert.ok(task.deadlineAt);
 const view=async()=> (await flowView(db,owner)).chains[0];
 const waiting=await view();assert.equal(waiting.status,'waiting');
 const choice={action:'decision',id,revision:waiting.revision,task:waiting.task,approve:true};
 assert.equal(await run(choice),'forbidden');assert.equal(await run(choice,other),'forbidden');
 assert.deepEqual(await run(choice,reviewer),{id});assert.equal(await run(choice,reviewer),'revisionConflict');
 assert.equal((await view()).status,'waiting');
 assert.deepEqual(await run(choice,third),{id});await execute();assert.equal((await view()).status,'done');
 assert.equal((await flowView(db,other)).chains.length,0);
 console.log('Team isolation, shared approval, duplicate vote and task limits passed');
});
