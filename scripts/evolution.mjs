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
});
