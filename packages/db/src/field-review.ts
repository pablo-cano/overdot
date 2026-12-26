import { sql } from 'drizzle-orm';
import { reviewValues, type ReviewInput, type ReviewedValues } from '@overdot/core';
import type { Database } from './database';
import type { TaskTransaction } from './task-storage';
import { artifactRepository } from './artifacts';

export async function saveReview(db: Database, owner: string, input: ReviewInput) {
  return db.transaction(async (tx) => {
    const { id, file, project, page, digest, name, fields } = input;
    const locked = await tx.execute(
      sql`select id from artifact where owner_id=${owner} and id=${file} and state='ready' and project_id=${project} and sha256=${digest} for share`,
    );
    if (!locked.rowCount) return;
    const source = await artifactRepository(tx, owner).pdfPage(file, page);
    if (!source?.text) return;
    const values = reviewValues(source.text, fields, !!source.ocrLanguage);
    if (values.some((f) => !['corrected', 'validated'].includes(f.state))) return;
    const saved =
      await tx.execute(sql`insert into field_review(id,owner_id,project_id,artifact_id,page,digest,name,fields)
      values(${id},${owner},${project},${file},${page},${digest},${name},${JSON.stringify(values)}::jsonb) on conflict do nothing`);
    return saved.rowCount ? { id } : undefined;
  });
}
export async function fieldReviews(
  db: Database | TaskTransaction,
  owner: string,
  filter: { project: string } | { id: string },
) {
  return (
    await db.execute<{
      id: string;
      name: string;
      project: string;
      file: string;
      page: number;
      digest: string;
      fields: ReviewedValues;
    }>(sql`
    select r.id,r.name,r.project_id project,r.artifact_id file,r.page,r.digest,r.fields
    from field_review r join artifact a on a.id=r.artifact_id and a.owner_id=r.owner_id and a.project_id=r.project_id and a.sha256=r.digest and a.state='ready'
    where r.owner_id=${owner} and ${'project' in filter ? sql`r.project_id=${filter.project}` : sql`r.id=${filter.id}`}
    order by r.created_at desc limit 24 ${'id' in filter ? sql`for share of a` : sql``}`)
  ).rows;
}
