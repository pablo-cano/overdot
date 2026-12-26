import {allocateReferences,type SelectionSummary} from '@overdot/core';
import {policyFor,selectReferences} from './reference-policy';
import type { KnowledgeEntry, KnowledgeFields, KnowledgeReference, Locale, Provider } from '@overdot/core';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { and, desc, eq, lt, sql } from 'drizzle-orm';
import type { Database } from './database';
import { repositoryReferences } from './project-access';
import { indexedRecall } from './vector-index';
import { hybrid } from './semantic';
import { projectExists } from './projects';
import { knowledgeEntries, knowledgeRevisions, knowledgeSearchDocument } from './schema';
import type { TaskTransaction } from './task-storage';

type KnowledgeMutation = { id: string } | { error: 'notFound' | 'revisionConflict' };
const pageSize = 20;
const historySize = 8;
const columns = {
  id: knowledgeEntries.id,
  title: knowledgeEntries.title,
  kind: knowledgeEntries.kind,
  body: knowledgeEntries.body,
  source: knowledgeEntries.source,
  version: knowledgeEntries.version,
  createdAt: knowledgeEntries.createdAt,
  updatedAt: knowledgeEntries.updatedAt,
};
const searchDocument = knowledgeSearchDocument(knowledgeEntries);
const searchQuery = (text: string) => sql`websearch_to_tsquery('simple'::regconfig, ${text})`;

function entryView(
  row: Omit<KnowledgeEntry, 'createdAt' | 'updatedAt'> & { createdAt: Date; updatedAt: Date },
): KnowledgeEntry {
  return { ...row, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}

export function knowledgeRepository(db: Database, ownerId: string, projectId: string) {
  const scope = and(eq(knowledgeEntries.ownerId, ownerId), eq(knowledgeEntries.projectId, projectId));
  const identity = (entryId: string) => and(scope, eq(knowledgeEntries.id, entryId));

  async function current(source: Pick<Database, 'select'>, entryId: string) {
    const [row] = await source.select(columns).from(knowledgeEntries).where(identity(entryId));
    return row && entryView(row);
  }

  return {
    find: (entryId: string) => current(db, entryId),
    async list(text: string, before?: string) {
      const earlier = before
        ? sql`(${knowledgeEntries.updatedAt}, ${knowledgeEntries.id}) < (
        select updated_at, id from knowledge_entry where owner_id = ${ownerId} and project_id = ${projectId} and id = ${before}
      )`
        : undefined;
      const query = text ? sql`${searchDocument} @@ ${searchQuery(text)}` : undefined;
      const rows = await db
        .select({
          id: columns.id,
          kind: columns.kind,
          title: columns.title,
          source: columns.source,
          version: columns.version,
        })
        .from(knowledgeEntries)
        .where(and(scope, query, earlier))
        .orderBy(desc(knowledgeEntries.updatedAt), desc(knowledgeEntries.id))
        .limit(pageSize + 1);
      return {
        entries: rows.slice(0, pageSize),
        olderThan: rows.length > pageSize ? rows[pageSize - 1]?.id : undefined,
      };
    },
    async create(values: KnowledgeFields) {
      if (!(await projectExists(db, ownerId, projectId))) return undefined;
      const [row] = await db
        .insert(knowledgeEntries)
        .values({ ...values, ownerId, projectId })
        .returning({ id: columns.id });
      if (!row) throw new Error('Knowledge insertion did not return a row.');
      return row;
    },
    async update(
      entryId: string,
      { version, ...values }: KnowledgeFields & { version: number },
    ): Promise<KnowledgeMutation> {
      return db.transaction(async (tx) => {
        const [row] = await tx.select(columns).from(knowledgeEntries).where(identity(entryId)).for('update');
        if (!row) return { error: 'notFound' };
        if (row.version !== version) return { error: 'revisionConflict' };
        await tx.insert(knowledgeRevisions).values({
          entryId: row.id,
          version,
          kind: row.kind,
          title: row.title,
          body: row.body,
          source: row.source,
          recordedAt: row.updatedAt,
        });
        await tx
          .update(knowledgeEntries)
          .set({ ...values, version: version + 1, updatedAt: sql`clock_timestamp()` })
          .where(identity(entryId));
        return { id: row.id };
      });
    },
    async remove(entryId: string, version: number): Promise<KnowledgeMutation> {
      return db.transaction(async (tx) => {
        const [row] = await tx
          .select({ id: columns.id, version: columns.version })
          .from(knowledgeEntries)
          .where(identity(entryId))
          .for('update');
        if (!row) return { error: 'notFound' };
        if (row.version !== version) return { error: 'revisionConflict' };
        await tx.delete(knowledgeEntries).where(identity(entryId));
        return { id: row.id };
      });
    },
    async view(entryId: string, before?: number) {
      return db.transaction(
        async (tx) => {
          const entry = await current(tx, entryId);
          if (!entry) return undefined;
          const rows = await tx
            .select({
              version: knowledgeRevisions.version,
              kind: knowledgeRevisions.kind,
              title: knowledgeRevisions.title,
              body: knowledgeRevisions.body,
              source: knowledgeRevisions.source,
              recordedAt: knowledgeRevisions.recordedAt,
            })
            .from(knowledgeRevisions)
            .where(
              and(
                eq(knowledgeRevisions.entryId, entry.id),
                before === undefined ? undefined : lt(knowledgeRevisions.version, before),
              ),
            )
            .orderBy(desc(knowledgeRevisions.version))
            .limit(historySize + 1);
          return {
            entry,
            revisions: rows
              .slice(0, historySize)
              .map((row) => ({ ...row, recordedAt: row.recordedAt.toISOString() })),
            olderThan: rows.length > historySize ? rows[historySize - 1]?.version : undefined,
          };
        },
        { isolationLevel: 'repeatable read', accessMode: 'read only' },
      );
    },
  };
}

const excludedWords = new Set([
  'about',
  'also',
  'could',
  'does',
  'from',
  'have',
  'please',
  'should',
  'some',
  'that',
  'their',
  'them',
  'then',
  'there',
  'these',
  'they',
  'this',
  'those',
  'want',
  'what',
  'when',
  'where',
  'which',
  'will',
  'with',
  'would',
  'your',
  'acerca',
  'algo',
  'como',
  'cómo',
  'cual',
  'cuál',
  'cuando',
  'cuándo',
  'donde',
  'dónde',
  'esta',
  'este',
  'esto',
  'hacer',
  'para',
  'pero',
  'podría',
  'puede',
  'quiero',
  'sobre',
  'también',
  'tengo',
  'tiene',
]);

function promptTerms(prompt: string, locale: Locale) {
  const terms = new Set<string>();
  for (const { isWordLike, segment } of new Intl.Segmenter(locale, { granularity: 'word' }).segment(prompt)) {
    if (!isWordLike) continue;
    const term = segment.normalize('NFC').toLocaleLowerCase(locale);
    const abbreviated =
      /^(?:iva|vat|sla|api|mcp|crm|kpi|pdf|sso|rr|qa|pr|ux|ui|sql|ai|ia|seo|erp|hr|b2b|b2c)$/u.test(term) ||
      /^[\p{Lu}\d]{2,3}$/u.test(segment);
    if ((!abbreviated && !/^[\p{L}\p{N}]{4,48}$/u.test(term)) || excludedWords.has(term)) continue;
    terms.add(term);
    if (terms.size === 12) break;
  }
  return [...terms].join(' OR ');
}

export type ProjectReferenceScope = {
  agentId?: string;
  createdAt?: Date;
  parentId?: string | null;
  ownerId: string;
  projectId: string | null;
  includeKnowledge: boolean;
  provider: Provider;
  prompt: string;
  locale: Locale;
};

type RuleRow = { id: string; version: number; kind: 'memory'; title: string; body: string; source: string };
function scopedRules(scope: { ownerId: string; projectId: string | null; agentId?: string }) {
  return sql`select id,version,'memory' as kind,title,body,changed_at,
 case when project_id is not null then 'memory/project' when agent_id is not null then 'memory/agent' else 'memory/user' end as source
 from memory_rule r where owner_id=${scope.ownerId} and body is not null and (project_id=${scope.projectId} or agent_id=${scope.agentId ?? null} or (project_id is null and agent_id is null))
 and not exists(select 1 from memory_rule x where x.owner_id=r.owner_id and x.topic=r.topic and x.body is not null
 and r.project_id is null and (x.project_id=${scope.projectId} or (r.agent_id is null and x.agent_id=${scope.agentId ?? null})))`;
}

export async function referencesForRun(
  db: Database | TaskTransaction,
  scope: ProjectReferenceScope,
  deterministicChild = false,
  report?:(value:SelectionSummary)=>Promise<void>,
): Promise<KnowledgeReference[]> {
  if (!scope.projectId || !scope.includeKnowledge || (scope.provider === 'deterministic' && !deterministicChild))
    return [];
  const files = await repositoryReferences(db, scope);
  const terms = promptTerms(scope.prompt, scope.locale);
  if (!terms && !process.env.OVERDOT_EMBEDDING_PORT) return selectReferences(db,scope,files,report);
  const query = searchQuery(terms);
  const selection = {
    id: columns.id,
    version: columns.version,
    kind: columns.kind,
    title: columns.title,
    source: columns.source,
    digest: sql<
      string | null
    >`(select topic||':'||fingerprint from memory_digest where note_id=knowledge_entry.id and version=knowledge_entry.version)`,
    body: columns.body,
  };
  const authorized = and(
    eq(knowledgeEntries.ownerId, scope.ownerId),
    eq(knowledgeEntries.projectId, scope.projectId),
  );
  const recent = [desc(knowledgeEntries.updatedAt), desc(knowledgeEntries.id)];
  const exact = await db
    .select(selection)
    .from(knowledgeEntries)
    .where(and(authorized, sql`${searchDocument} @@ ${query}`))
    .orderBy(desc(sql`ts_rank(${searchDocument}, ${query})`), ...recent)
    .limit(10);
  const candidates = await db
    .select(selection)
    .from(knowledgeEntries)
    .where(authorized)
    .orderBy(...recent)
    .limit(48);
  const rules = (
    await db.execute<
      RuleRow & { rank: number }
    >(sql`select r.*,ts_rank(to_tsvector('simple',title||' '||body),${query}) as rank
    from (${scopedRules(scope)}) r order by rank desc,changed_at desc,id limit 32`)
  ).rows;
  const lexical = [...rules.filter((r) => r.rank > 0), ...exact].slice(0, 10);
  const indexed = await indexedRecall(
    db,
    { ownerId: scope.ownerId, projectId: scope.projectId, rules: scopedRules(scope) },
    scope.prompt,
  );
  const matches = await hybrid(scope.prompt, terms.split(' OR '), lexical, [...rules, ...candidates], indexed);
  const entries = matches.map(({ id, version, kind, title, source, excerpt }) => ({
    id,
    version,
    kind,
    title,
    source,
    excerpt,
  }));
  return selectReferences(db,scope,[...entries,...files],report);
}

export async function recallReceipt(
  tx: TaskTransaction,
  scope: {
    ownerId: string;
    projectId: string | null;
    agentId: string;
    provider: Provider;
    createdAt: Date;
    includeKnowledge: boolean;
  },
  references: KnowledgeReference[],
) {
  if (!references.length) return null;
  if (!scope.includeKnowledge || !scope.projectId || references.length > 7) return false;
  const policy=await policyFor(tx,scope.ownerId,scope.projectId,true);
  if(!policy||allocateReferences(references,policy).selected.length!==references.length)return false;
  const allowed = await tx.execute(
    sql`select id from agent where owner_id=${scope.ownerId} and id=${scope.agentId} and knowledge_access for share`,
  );
  if (!allowed.rowCount) return false;
  const files = await repositoryReferences(tx, {
    ...scope,
    projectId: scope.projectId,
    includeKnowledge: true,
    prompt: '',
    locale: 'en',
  });
  const notes = [];
  for (const reference of references) {
    if (
      files.some(
        (file) =>
          file.id === reference.id &&
          file.title === reference.title &&
          file.excerpt === reference.excerpt &&
          file.source === reference.source,
      )
    )
      continue;
    const { id, title, excerpt, version } = reference;
    const learned = reference.source.startsWith('memory/')
      ? (await tx.execute<RuleRow>(sql`${scopedRules(scope)} and id=${id} for share`)).rows
      : [];
    const [row] = learned.length
      ? learned
      : await tx
          .select(columns)
          .from(knowledgeEntries)
          .where(
            and(
              eq(columns.id, id),
              eq(knowledgeEntries.projectId, scope.projectId),
              eq(knowledgeEntries.ownerId, scope.ownerId),
            ),
          )
          .for('share');
    if (
      !row ||
      row.version !== version ||
      row.title !== title ||
      row.source !== reference.source ||
      !row.body.includes(excerpt)
    )
      return false;
    notes.push({
      id,
      version,
      start: Array.from(row.body.slice(0, row.body.indexOf(excerpt))).length + 1,
      size: Array.from(excerpt).length,
    });
  }
  return notes.length ? notes : null;
}

export type SourceReceipt = {
  status:'current'|'changed'|'unavailable'|'rule';
  project?:string; id?:string; title?:string; version?:number; excerpt?:string; latest?:number; now?:string;
};

export function receiptView(column: PgColumn | ReturnType<typeof sql>, scope:'chat'|'task'|'ct'|'job') {
  const subject=scope==='chat'?sql`conversation c where c.id=conversation_turn.conversation_id`:
    scope==='ct'?sql`conversation c where c.id=ct.conversation_id`:
    scope==='job'?sql`task c where c.id=task.id`:sql`task c where c.id=task_attempt.task_id`;
  return sql<SourceReceipt[] | null>`(
    select jsonb_agg(case
      when k.id is not null and (k.version=r.v or h.version is not null) then
        jsonb_build_object('id',k.id,'version',r.v,'latest',k.version,'project',k.project_id,'title',coalesce(h.title,k.title),
          'status',case when h.version is null then 'current' else 'changed' end,
          'excerpt',substr(coalesce(h.body,k.body),r.pos,r.len),
          'now',case when h.version is not null then left(k.body,1200) end)
      when m.id is not null then jsonb_build_object('status','rule','title',m.title,'version',m.version,
          'id',m.id,'excerpt',substr(m.body,r.pos,r.len))
      else jsonb_build_object('status','unavailable') end order by r.n)
    from (select (x->>'id')::uuid id,(x->>'version')::int v,(x->>'start')::int pos,(x->>'size')::int len,n
      from jsonb_array_elements(${column}) with ordinality as i(x,n) limit 7) r
    left join lateral (select c.owner_id,c.project_id,c.agent_id from ${subject}
      and exists(select from agent a where a.id=c.agent_id and a.owner_id=c.owner_id and a.knowledge_access)) s on true
    left join knowledge_entry k on k.id=r.id and k.owner_id=s.owner_id and k.project_id=s.project_id
    left join knowledge_revision h on h.entry_id=k.id and h.version=r.v and r.v<k.version
    left join memory_rule m on m.id=r.id and m.owner_id=s.owner_id and m.body is not null and m.version=r.v
      and (m.project_id=s.project_id or m.agent_id=s.agent_id or (m.project_id is null and m.agent_id is null))
  )`;
}

export async function freshSources(tx:TaskTransaction,owner:string,task:string) {
  const changed=await tx.execute(sql`select p.id from task t
    join task_attempt a on a.task_id=t.id and a.number=t.attempt_count
    join project p on p.id=t.project_id and p.owner_id=t.owner_id
    where t.owner_id=${owner} and t.id=${task} and t.include_knowledge and
      (a.selection->>'version')::integer is distinct from coalesce((p.reference_policy->>'version')::integer,0)
    for share of p`);
  if(changed.rowCount)return false;
  const {rows:[result]}=await tx.execute<{ok:boolean}>(sql`
    with refs as (select r.id,r.version,t.project_id,t.agent_id from task t
      join task_attempt a on a.task_id=t.id and a.number=t.attempt_count
      cross join lateral jsonb_to_recordset(a.recall) r(id uuid,version int)
      where t.owner_id=${owner} and t.id=${task}),
    allowed as (select g.id from agent g join refs r on r.agent_id=g.id
      where g.owner_id=${owner} and g.knowledge_access for share of g),
    notes as (select k.id,k.version from knowledge_entry k join refs r on r.id=k.id and r.project_id=k.project_id
      where k.owner_id=${owner} order by k.id for share of k),
    rules as (select m.id,m.version from memory_rule m join refs r on m.id=r.id
      where m.owner_id=${owner} and m.body is not null and (m.project_id=r.project_id or m.agent_id=r.agent_id
        or (m.project_id is null and m.agent_id is null)) order by m.id for share of m)
    select not exists(select from refs r where not exists(select from allowed where id=r.agent_id)
      or not exists(select from notes where id=r.id and version=r.version
        union all select from rules where id=r.id and version=r.version)) as ok`);
  return !!result?.ok;
}
