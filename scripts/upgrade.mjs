import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { executeTask } from '../apps/worker/src/task-worker.ts';
import { taskQueue } from '../packages/db/src/task-queue.ts';
import { setupDatabase } from '../packages/db/src/installation.ts';
import { migrateDatabase } from '../packages/db/src/migrate.ts';
import { assertDatabaseReady, connectDatabase } from '../packages/db/src/database.ts';
import { withTestDatabase } from './test-database.mjs';

const require = createRequire(new URL('../packages/db/package.json', import.meta.url));
const { migrate } = require('drizzle-orm/node-postgres/migrator');
const user = randomUUID();
const contents = Buffer.from('Historical report');
const hash = data => createHash('sha256').update(data).digest('hex');

async function installPrevious(url, root, version) {
  const factory = version === '0.9.30'||version === '0.10.14'||version === '0.10.28';
  const consolidated = version === '0.9.23';
  const current = version === '0.9.13';
  const platform = version === '0.9.6';
  const preview = version !== '0.5.16';
  const previous = version === '0.8.19';
  const recent = version === '0.8.15';
  const source = fileURLToPath(new URL('../packages/db/migrations/', import.meta.url));
  const folder = join(root, 'baseline');
  const journal = JSON.parse(await readFile(join(source, 'meta/_journal.json'), 'utf8'));
  journal.entries = journal.entries.filter(entry => entry.idx <= (factory ? 77 : consolidated ? 74 : current ? 70 : platform ? 67 : previous ? 62 : recent ? 61 : preview ? 60 : 47));
  assert.equal(journal.entries.at(-1).tag, factory ? '0077_worker_sample' : consolidated ? '0074_evaluation_budget' : current ? '0070_device_check' : platform ? '0067_blueprint' : previous ? '0062_effect_review' : recent ? '0061_evidence' : preview ? '0060_trial_calls' : '0047_learning_preferences');
  await mkdir(join(folder, 'meta'), { recursive: true });
  await writeFile(join(folder, 'meta/_journal.json'), JSON.stringify(journal));
  for (const { tag } of journal.entries) await copyFile(join(source, tag + '.sql'), join(folder, tag + '.sql'));
  const { db, close } = connectDatabase(url);
  try {
    await migrate(db, { migrationsFolder: folder });
    if(factory)await assertDatabaseReady(db);
    else await assert.rejects(assertDatabaseReady(db), consolidated ? /archived/ : current ? /admission|reserved/ : platform ? /task_policy/ : previous ? /field_review/ : preview ? /document_pages|simulation|reconciled_at|reconciled_by/ : /definition|order_revision|parallel_work|evaluation_skill_decision/);
    const query = async (text, args) => (await db.$client.query(text, args)).rows;
    await query('insert into "user"(id,name,email) values($1,$2,$3)', [user, 'Owner', 'upgrade@example.test']);
    await query('insert into workspace(owner_id) values($1)', [user]);
    const [{ id: agent }] = await query("insert into agent(owner_id,name) values($1,'Writer') returning id", [user]);
    const [{ id: project }] = await query("insert into project(owner_id,name,objective) values($1,'Atlas','Test') returning id", [user]);
    await query(`insert into task(owner_id,request_id,agent_id,provider,instructions,locale,title,objective)
      values ($1,gen_random_uuid(),$2,'deterministic','','en','Count','Count the words')`, [user, agent]);
    await writeFile(join(root, 'prior.txt'), contents);
    await query(`insert into artifact(owner_id,project_id,filename,format,origin,state,sha256,bytes)
      values ($1,$2,'prior.txt','text','upload','ready',$3,$4)`, [user, project, hash(contents), contents.length]);
    if (factory) {
      await query("insert into workflow_blueprint(owner_id,id,revision,definition,archived) values ($1,gen_random_uuid(),1,'{}',true)",[user]);
      await query("insert into worker_sample(instance,cpu,rss,heap,capacity,active) values(gen_random_uuid(),0,1024,512,3,1)");
      return;
    }
    if (consolidated) {
      await query("insert into workflow_blueprint(owner_id,id,revision,definition) values($1,gen_random_uuid(),1,'{}')",[user]);
      await query('alter table workflow_blueprint add column archived text');
      await assert.rejects(migrateDatabase(url));
      assert.equal((await query('select count(*)::int n from drizzle.__drizzle_migrations'))[0].n,journal.entries.length);
      await query('alter table workflow_blueprint drop column archived');
      return;
    }
    if (current) {
      await query("insert into task_policy values ($1,'workspace','workspace',1,'{}')",[user]);
      await query('alter table task add column admission text');
      await assert.rejects(migrateDatabase(url));
      assert.equal((await query("select count(*)::int n from information_schema.columns where table_name='task_policy' and column_name='reserved'"))[0].n,0);
      await query('alter table task drop column admission');
      return;
    }
    if (platform) {
      await query('create table task_policy (placeholder text)');
      await assert.rejects(migrateDatabase(url));
      assert.equal((await query('select count(*)::int n from drizzle.__drizzle_migrations'))[0].n, journal.entries.length);
      assert.equal((await query("select to_regclass('workflow_vote') as created"))[0].created,null);
      await query('drop table task_policy');
      return;
    }
    if (previous) {
      await query('create table workflow_blueprint (placeholder text)');
      await assert.rejects(migrateDatabase(url));
      assert.equal((await query('select count(*)::int n from drizzle.__drizzle_migrations'))[0].n, journal.entries.length);
      assert.equal((await query("select to_regclass('field_review') as created"))[0].created,null);
      await query('drop table workflow_blueprint');
      return;
    }
    if (recent) {
      await query(`insert into mcp_effect(id,owner_id,connector,revision,actor,tool,fingerprint,parameters,state,reconciled_at)
        select gen_random_uuid(),$1,gen_random_uuid(),1,$1,'send','sample','{}','uncertain',resolved
        from (values (now()), (null)) as prior(resolved)`, [user]);
      await query('alter table mcp_effect add column reconciled_by text');
      await assert.rejects(migrateDatabase(url));
      assert.equal((await query('select count(*)::int n from drizzle.__drizzle_migrations'))[0].n, journal.entries.length);
      await query('alter table mcp_effect drop column reconciled_by');
      return;
    }
    if (preview) {
      await query('alter table skill_trial add column simulation smallint');
      await assert.rejects(migrateDatabase(url));
      assert.equal((await query('select count(*)::int n from drizzle.__drizzle_migrations'))[0].n, journal.entries.length);
      assert.deepEqual(await query("select 1 from information_schema.columns where (table_name,column_name) in (('task_attempt','document_pages'),('mcp_effect','reconciled_at'))"), []);
      await query('alter table skill_trial drop column simulation');
      if (version === '0.8.12 personal') {
        const code = randomUUID(), expected = randomUUID();
        for (const name of ['0001_store.sql','0002_identity.sql'])
          await query(await readFile(join(source,'personal',name),'utf8'));
        await query('insert into overdot_personal.identity_v1(installation,creator_digest) values ($1,$2)', [expected,hash(code)]);
        const request = {mode:'create',expected,code};
        const config = {connectionString:url};
        await assert.rejects(setupDatabase(config,{...request,code:randomUUID()}));
        await setupDatabase(config,{...request,check:true});
        assert.equal((await query('select count(*)::int n from drizzle.__drizzle_migrations'))[0].n,journal.entries.length);
        assert.equal((await setupDatabase(config,request)).id,expected);
        Object.assign(process.env,{OVERDOT_RUNTIME:'personal',OVERDOT_STORAGE:'postgres',OVERDOT_PERSONAL_ID:expected});
        delete process.env.OVERDOT_ARTIFACT_DIR;
      }
      return;
    }
    await query('create table parallel_work (placeholder text)');
    await assert.rejects(migrateDatabase(url));
    assert.equal((await query('select count(*)::int n from drizzle.__drizzle_migrations'))[0].n, journal.entries.length);
    assert.deepEqual(await query("select 1 from information_schema.columns where table_name='task' and column_name='priority'"), []);
    await query('drop table parallel_work');
  } finally {
    await close();
  }
}

for (const version of ['0.5.16','0.8.12','0.8.15','0.8.19','0.9.6','0.9.13','0.9.23','0.9.30','0.10.14','0.10.28','0.8.12 personal']) await withTestDatabase(async ({ db, root, rows }) => {
  if(version==='0.9.30'||version==='0.10.14'||version==='0.10.28'){
    assert.equal((await rows('select count(*)::int n from drizzle.__drizzle_migrations'))[0].n,78);
    assert.deepEqual(await rows('select revision,archived from workflow_blueprint'),[{revision:1,archived:true}]);
    assert.deepEqual(await rows('select capacity,active from worker_sample'),[{capacity:3,active:1}]);
  }
  if(version==='0.9.23')assert.deepEqual(await rows('select revision,archived from workflow_blueprint'),[{revision:1,archived:false}]);
  if(version==='0.9.13')assert.deepEqual(await rows('select revision,reserved from task_policy'),[{revision:1,reserved:0}]);
  if (version === '0.8.15') {
    assert.deepEqual(await rows(`select actor,reconciled_by,state from mcp_effect order by reconciled_at nulls first`), [
      {actor:user,reconciled_by:null,state:'uncertain'}, {actor:user,reconciled_by:user,state:'uncertain'},
    ]);
  }
  const [file] = await rows('select owner_id, sha256 from artifact');
  assert.equal(file.owner_id, user);
  assert.equal(file.sha256, hash(await readFile(join(root, 'prior.txt'))));
  const queue = taskQueue(db);
  const task = await queue.claim(8000);
  assert.equal(task.provider, 'deterministic');
  await executeTask(queue, task, new AbortController().signal, 8000);
  const [result] = await rows('select owner_id, state, priority, order_revision from task where id=$1', [task.id]);
  assert.deepEqual(result, { owner_id: user, state: 'completed', priority: 0, order_revision: 0 });
  console.log('Populated ' + version + (version==='0.9.30'||version==='0.10.14'||version==='0.10.28'?' schema reuse, history and Worker passed':' migration, failed upgrade rollback, history and Worker passed'));
}, (url,root) => installPrevious(url,root,version));
