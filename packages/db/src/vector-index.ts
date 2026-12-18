import { sql, type SQL } from 'drizzle-orm';
import type { Database } from './database';
import type { TaskTransaction } from './task-storage';
import { embed, embeddingModel } from './semantic';

type Store = Database | TaskTransaction;
type Source = { id: string; title: string; body: string; version: number; rule: boolean };
type Scope = { ownerId: string; projectId: string | null; rules: SQL };
function missing(scope?: Scope) {
  const model = embeddingModel();
  return sql`select id,title,body,version,false as rule from knowledge_entry k where
 ${scope ? sql`k.owner_id=${scope.ownerId} and k.project_id=${scope.projectId} and` : sql.empty()}
 not exists(select 1 from memory_vector v where v.note_id=k.id and v.model=${model} and v.version=k.version and v.part=0)
 union all select id,title,body,version,true from ${scope ? sql`(${scope.rules})` : sql`memory_rule`} r where body is not null and
 not exists(select 1 from memory_vector v where v.rule_id=r.id and v.model=${model} and v.version=r.version and v.part=0)`;
}
const excerpt = (s: string, i: number) => s.slice(i * 700, i * 700 + 800).replace(/\p{Cs}/gu, '');
const array = (v: number[]) => '{' + v.join(',') + '}';

export async function indexMemory(db: Store, scope?: Scope) {
  if (!process.env.OVERDOT_EMBEDDING_PORT) return 0;
  const model = embeddingModel();
  const rows = (await db.execute<Source>(sql`select * from (${missing(scope)}) s order by id limit 16`)).rows;
  const batch: { row: Source; part: number; text: string }[] = [];
  let longest = 0;
  for (const row of rows) {
    const n = Math.max(1, Math.ceil((row.body.length - 100) / 700));
    longest = Math.max(longest, row.title.length + Math.min(row.body.length, 800));
    if (batch.length && (batch.length + n > 16 || (batch.length + n) * longest > 5200)) break;
    for (let i = 0; i < n; i++)
      batch.push({ row, part: i, text: 'passage: ' + row.title + ' ' + excerpt(row.body, i) });
  }
  if (!batch.length) return 0;
  const vectors = await embed(
    batch.map((v) => v.text),
    scope ? 1800 : 12000,
  ).catch(() => []);
  if (!vectors.length) return 0;
  const values = batch.map(
    ({ row, part }, i) =>
      sql`(${row.id}::uuid,${row.rule}::boolean,${row.version}::int,${part}::int,${array(vectors[i]!)}::real[])`,
  );
  const result =
    await db.execute(sql`with batch(id,is_rule,version,part,embedding) as (values ${sql.join(values, sql`,`)}),
 notes as (select k.id,k.version from knowledge_entry k where k.id in (select id from batch where not is_rule) order by k.id for share),
 rules as (select r.id,r.version from memory_rule r where r.id in (select id from batch where is_rule) order by r.id for share)
 insert into memory_vector(note_id,rule_id,version,model,part,embedding)
 select k.id,r.id,b.version,${model},b.part,b.embedding from batch b
 left join notes k on not b.is_rule and k.id=b.id and k.version=b.version
 left join rules r on b.is_rule and r.id=b.id and r.version=b.version
 where k.id is not null or r.id is not null
 on conflict(note_id,rule_id,part) do update set embedding=excluded.embedding,model=excluded.model,version=excluded.version`);
  return result.rowCount ?? 0;
}

export async function indexedRecall(db: Store, scope: Scope, prompt: string) {
  if (!process.env.OVERDOT_EMBEDDING_PORT) return [];
  await indexMemory(db, scope);
  const [v] = await embed(['query: ' + prompt]).catch(() => []);
  if (!v) return [];
  const minimum = Number(process.env.OVERDOT_EMBEDDING_MINIMUM ?? 0.83);
  const configured=Number(process.env.OVERDOT_EMBEDDING_CANDIDATE_MINIMUM??minimum);
  const floor=Number.isFinite(configured)&&Number.isFinite(minimum)?Math.max(0.5,Math.min(minimum,configured)):0.83;
  const matches = await db.execute<
    Omit<Source, 'rule'> & {
      kind: 'memory' | 'decision' | 'document';
      source: string;
      digest: string | null;
      part: number;
      score: number;
    }
  >(sql`
 with accessible as (
 select id,title,body,source,version,kind::text,false as is_rule from knowledge_entry
 where owner_id=${scope.ownerId} and project_id=${scope.projectId}
 union all select id,title,body,source,version,kind,true from (${scope.rules}) r
 ), scored as materialized (
 select a.id,a.is_rule,a.version,m.part,memory_similarity(m.embedding,${array(v)}::real[]) as score
 from accessible a join memory_vector m on m.version=a.version and m.model=${embeddingModel()} and
 ((not a.is_rule and m.note_id=a.id) or (a.is_rule and m.rule_id=a.id))
 ), ranked as (
 select distinct on (id) * from scored where score>=${floor} order by id,score desc,part
 ) select a.*,r.part,r.score,(select topic||':'||fingerprint from memory_digest where note_id=a.id and version=a.version and not a.is_rule) as digest from ranked r join accessible a using(id,is_rule,version) order by score desc,id limit 20`);
  return matches.rows.filter(({score},i,list)=>score>=minimum||(!i&&score-(list[1]?.score??floor-0.01)>=0.006)).map(({ score, part, ...row }) => ({ row, excerpt: excerpt(row.body, part), score }));
}
