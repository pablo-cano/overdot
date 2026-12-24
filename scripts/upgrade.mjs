import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { executeTask } from '../apps/worker/src/task-worker.ts';
import { taskQueue } from '../packages/db/src/task-queue.ts';
import { migrateDatabase } from '../packages/db/src/migrate.ts';
import { assertDatabaseReady, connectDatabase } from '../packages/db/src/database.ts';
import { withTestDatabase } from './test-database.mjs';

const require = createRequire(new URL('../packages/db/package.json', import.meta.url));
const { migrate } = require('drizzle-orm/node-postgres/migrator');
const user = randomUUID();
const contents = Buffer.from('Historical report');
const hash = data => createHash('sha256').update(data).digest('hex');

async function installPrevious(url, root, preview) {
  const source = fileURLToPath(new URL('../packages/db/migrations/', import.meta.url));
  const folder = join(root, 'baseline');
  const journal = JSON.parse(await readFile(join(source, 'meta/_journal.json'), 'utf8'));
  journal.entries = journal.entries.filter(entry => entry.idx <= (preview ? 60 : 47));
  assert.equal(journal.entries.at(-1).tag, preview ? '0060_trial_calls' : '0047_learning_preferences');
  await mkdir(join(folder, 'meta'), { recursive: true });
  await writeFile(join(folder, 'meta/_journal.json'), JSON.stringify(journal));
  for (const { tag } of journal.entries) await copyFile(join(source, tag + '.sql'), join(folder, tag + '.sql'));
  const { db, close } = connectDatabase(url);
  try {
    await migrate(db, { migrationsFolder: folder });
    await assert.rejects(assertDatabaseReady(db), preview ? /document_pages|simulation|reconciled_at/ : /definition|order_revision|parallel_work|evaluation_skill_decision/);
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
    if (preview) {
      await query('alter table skill_trial add column simulation smallint');
      await assert.rejects(migrateDatabase(url));
      assert.equal((await query('select count(*)::int n from drizzle.__drizzle_migrations'))[0].n, journal.entries.length);
      assert.deepEqual(await query("select 1 from information_schema.columns where (table_name,column_name) in (('task_attempt','document_pages'),('mcp_effect','reconciled_at'))"), []);
      await query('alter table skill_trial drop column simulation');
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

for (const preview of [false,true]) await withTestDatabase(async ({ db, root, rows }) => {
  const [file] = await rows('select owner_id, sha256 from artifact');
  assert.equal(file.owner_id, user);
  assert.equal(file.sha256, hash(await readFile(join(root, 'prior.txt'))));
  const queue = taskQueue(db);
  const task = await queue.claim(8000);
  assert.equal(task.provider, 'deterministic');
  await executeTask(queue, task, new AbortController().signal, 8000);
  const [result] = await rows('select owner_id, state, priority, order_revision from task where id=$1', [task.id]);
  assert.deepEqual(result, { owner_id: user, state: 'completed', priority: 0, order_revision: 0 });
  console.log('Populated ' + (preview ? '0.8.12' : '0.5.16') + ' migration, failed upgrade rollback, history and Worker passed');
}, (url,root) => installPrevious(url,root,preview));
