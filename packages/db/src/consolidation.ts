import { memoryTopic, normalizeRule } from '@overdot/core';
import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { Database } from './database';
import { embeddingModel } from './semantic';

export async function reviewMemory(db: Database) {
  return db.transaction(async (tx) => {
    const [user] = (
      await tx.execute<{ owner: string }>(sql`select owner_id as owner from practice_setting where dreaming
 and (reviewed_at is null or reviewed_at<now()-interval '1 minute') order by reviewed_at nulls first limit 1 for update skip locked`)
    ).rows;
    if (!user) return false;
    const notes = (
      await tx.execute<{
        id: string;
        title: string;
        body: string;
        version: number;
      }>(sql`select k.id,k.title,k.body,k.version from knowledge_entry k
 left join memory_digest d on d.note_id=k.id and d.version=k.version
 where k.owner_id=${user.owner} and k.kind='memory' and d.note_id is null order by k.id limit 100 for share of k`)
    ).rows;
    if (notes.length) {
      const entries = notes.map(
        (k) =>
          sql`(${k.id},${k.version},${memoryTopic(k.title)},${createHash('sha256').update(normalizeRule(k.body)).digest('hex')})`,
      );
      await tx.execute(sql`insert into memory_digest(note_id,version,topic,fingerprint) values ${sql.join(entries, sql`,`)}
 on conflict(note_id) do update set topic=excluded.topic,version=excluded.version,fingerprint=excluded.fingerprint`);
    }
    const model = embeddingModel();
    const inspected = await tx.execute(sql`with pending as materialized (
      select k.id,k.project_id,d.topic,count(*)::int as parts from knowledge_entry k
      join memory_digest d on d.note_id=k.id and d.version=k.version
      join memory_vector v on v.note_id=k.id and v.version=k.version and v.model=${model}
      where k.owner_id=${user.owner} and k.kind='memory' and coalesce(k.source,'') not like 'summary/%'
      group by k.id,d.note_id having d.scanned_model is distinct from ${model} or d.scanned_parts is distinct from count(*)::int
      order by k.id limit 6
    ), candidates as materialized (
      select least(p.id,b.id) a,greatest(p.id,b.id) b,max(memory_similarity(x.embedding,y.embedding)) score
      from pending p join memory_vector x on x.note_id=p.id and x.model=${model}
      join knowledge_entry b on b.owner_id=${user.owner} and b.kind='memory' and b.project_id=p.project_id and b.id<>p.id and coalesce(b.source,'') not like 'summary/%'
      join memory_digest d on d.note_id=b.id and d.version=b.version and d.topic<>p.topic
      join memory_vector y on y.note_id=b.id and y.version=b.version and y.model=${model}
      group by 1,2
    ), saved as (
      insert into memory_pair(a,b,model,score)
      select a,b,${model},score from candidates where score>=0.925
      on conflict (a,b) do update set model=excluded.model,score=excluded.score
    )
    update memory_digest d set scanned_model=${model},scanned_parts=p.parts from pending p where d.note_id=p.id`);
    await tx.execute(
      sql`update practice_setting set reviewed_at=case when ${notes.length === 100 || inspected.rowCount === 6} then now()-interval '1 minute' else now() end where owner_id=${user.owner}`,
    );
    return true;
  });
}

export async function memoryView(db: Database, owner: string) {
  const coverage = (
    await db.execute<{
      total: number;
      indexed: number;
    }>(sql`select count(*)::int as total,count(*) filter(where ready)::int as indexed from (
 select exists(select 1 from memory_vector v where v.note_id=k.id and v.version=k.version and v.model=${embeddingModel()} and part=0) ready from knowledge_entry k where owner_id=${owner}
 union all select exists(select 1 from memory_vector v where v.rule_id=r.id and v.version=r.version and v.model=${embeddingModel()} and part=0) from memory_rule r where owner_id=${owner} and body is not null) q`)
  ).rows[0]!;
  const digest = (
    await db.execute<{
      project: string;
      title: string;
      copies: number;
      variants: number;
      examples: string[];
    }>(sql`select k.project_id as project,min(k.title) as title,count(*)::int as copies,count(distinct k.fingerprint)::int as variants,
 (array_agg(to_char(k.updated_at at time zone 'UTC','YYYY-MM-DD')||' · '||left(k.body,240) order by k.updated_at desc,k.id) filter(where k.rn=1))[1:5] as examples from
 (select n.*,d.topic,d.fingerprint,row_number() over(partition by n.project_id,d.topic,d.fingerprint order by n.updated_at desc,n.id) rn
 from memory_digest d join knowledge_entry n on n.id=d.note_id and n.version=d.version where n.owner_id=${owner} and n.kind='memory') k
 group by k.project_id,k.topic having count(*)>1 order by max(k.updated_at) desc,k.project_id,k.topic limit 30`)
  ).rows;
  const [setting] = (
    await db.execute<{ dreaming: boolean }>(sql`select dreaming from practice_setting where owner_id=${owner}`)
  ).rows;
  const similar = setting?.dreaming
    ? (
        await db.execute<{
          project: string;
          leftId: string;
          rightId: string;
          v1: number;
          v2: number;
          leftTitle: string;
          rightTitle: string;
          leftBody: string;
          rightBody: string;
          score: number;
          leftDate: string;
          rightDate: string;
        }>(sql`select a.id as "leftId",b.id as "rightId",a.version as v1,b.version as v2,a.project_id project,a.title as "leftTitle",b.title as "rightTitle",left(a.body,640) as "leftBody",left(b.body,640) as "rightBody",
        a.updated_at::text as "leftDate",b.updated_at::text as "rightDate",p.score from memory_pair p
        join knowledge_entry a on a.id=p.a join knowledge_entry b on b.id=p.b and b.project_id=a.project_id
        where a.owner_id=${owner} and b.owner_id=${owner} and p.model=${embeddingModel()}
        and not exists(select from knowledge_entry s where s.owner_id=${owner} and s.project_id=a.project_id and s.source=concat('summary/',a.id,'@',a.version,'/',b.id,'@',b.version))
        order by p.score desc,a.id,b.id limit 16`)
      ).rows
    : [];
  const vault = (
    await db.execute<{ id: string; address: string; agent: string; project: string | null }>(
      sql`select id,address,agent_id as agent,project_id as project from site_vault where owner_id=${owner} order by address`,
    )
  ).rows;
  const batches = (
    await db.execute<{
      batch: string;
      project: string;
      source: string;
      created: string;
      count: number;
    }>(sql`select import_batch batch,project_id project,min(source) as source,max(created_at)::text as created,count(*)::int as count
    from knowledge_entry where owner_id=${owner} and kind='memory' and version=1 and import_batch is not null group by project_id,import_batch order by max(created_at) desc limit 30`)
  ).rows;
  return { batches, vault, coverage, digest, similar, dreaming: setting?.dreaming ?? false };
}
