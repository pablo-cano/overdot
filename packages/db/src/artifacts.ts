import { createHash } from 'node:crypto';
import { artifactFormatFromName, artifactUploadFormatSchema, artifactLimits, artifactMetadataSchema, isStillImage, pdfExtractionSchema, pdfLimits, type MediaStatus, type PdfExtraction, type PdfInfo, type PdfSearchResult, type DocumentPages, type ArtifactContext, type ArtifactFormat, type ArtifactMetadata, type ArtifactStore, type DocumentCitation, type DocumentFormat, type Locale } from '@overdot/core';
import { and, asc, desc, eq, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import type { Database } from './database';
import { researchSnapshots } from './research';
import { artifactDeletion, artifactExtraction, artifactExtracts, artifactPdf, artifactPdfPages, artifacts, conversations, projects, taskAttempts, tasks, turns, webSearches, workspaces } from './schema';
import { admitService } from './service-policy';
import { wallTime, type TaskTransaction } from './task-storage';

export type DocumentSubject = { lane: 'task' | 'turn'; id: string; number?: number };
export type DocumentContext = { taskId: string | null; turnId: string | null; conversationId: string | null; projectId: string | null; title: string; reply: string; locale: Locale; sources: DocumentCitation[] };
type Scope = { projectId?: string; conversationId?: string };
export type UploadedFile = { filename: string; format: ArtifactFormat; bytes: Uint8Array; excerpt: string | null; provenance?: DocumentCitation[]; pdf?: PdfExtraction };
type Purpose = { origin: 'upload'; uploaderId?:string; requestId?:string } & Scope | { origin: 'generated'; subject: DocumentSubject; running: boolean };
class ArtifactAdmissionDenied extends Error {}

const checksum = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');
const item = { id: artifacts.id, filename: artifacts.filename, format: artifacts.format, origin: artifacts.origin, bytes: artifacts.bytes, sha256: artifacts.sha256,
  createdAt: artifacts.createdAt, projectId: artifacts.projectId, conversationId: artifacts.conversationId, taskId: artifacts.taskId, turnId: artifacts.turnId, provenance: artifacts.provenance,
  previewable: sql<boolean>`${artifactExtracts.artifactId} is not null`,
  pdf:sql<PdfInfo|null>`case when ${artifactPdf.artifactId} is null then null else json_build_object('pageCount',${artifactPdf.pageCount},'status',${artifactPdf.status},'imagePages',${artifactPdf.imagePages}) end`,
  extraction:sql<MediaStatus|null>`case when ${artifactExtraction.artifactId} is null then null else json_build_object('kind',${artifactExtraction.kind},'language',${artifactExtraction.language},'state',${artifactExtraction.state},'failure',${artifactExtraction.failure},'retryable',coalesce(${artifactExtraction.kind}='ocr' and ${artifactExtraction.state}='failed' and ${artifactExtraction.attempt}<2 and ${artifactExtraction.failure} in ('unavailable','interrupted'),false)) end`,
};
const toMetadata = (row: Omit<ArtifactMetadata, 'createdAt'> & { createdAt: Date }) => artifactMetadataSchema.parse({ ...row, createdAt: row.createdAt.toISOString() });

async function contextFor(db: Pick<Database, 'select'>, ownerId: string, subject: DocumentSubject, running: boolean, format: ArtifactFormat): Promise<DocumentContext | undefined> {
  const liveTask = running && subject.number !== undefined ? and(sql`(${tasks.initiatorId} is null or workspace_actor_permits(${tasks.ownerId},${tasks.initiatorId}))`,eq(tasks.state, 'running'), eq(tasks.attemptCount, subject.number), eq(tasks.documentFormat, format as DocumentFormat), sql`${tasks.leaseUntil} > ${wallTime}`, isNotNull(taskAttempts.dispatchedAt), isNull(taskAttempts.checkpointAt)) : and(eq(tasks.state, 'completed'), eq(taskAttempts.state, 'completed'));
  if (subject.lane === 'task') {
    const [row] = await db.select({ taskId: tasks.id, conversationId: tasks.conversationId, projectId: tasks.projectId,
      title: tasks.title, reply: taskAttempts.reply, locale: tasks.locale, original: tasks.researchUrls, ledger: tasks.researchLedger, discovery: webSearches.evidence,
    }).from(tasks).innerJoin(taskAttempts, and(eq(taskAttempts.taskId, tasks.id), eq(taskAttempts.number, tasks.attemptCount)))
      .leftJoin(webSearches, eq(webSearches.taskId, tasks.id))
      .where(and(eq(tasks.ownerId, ownerId), eq(tasks.id, subject.id), isNull(tasks.codingRepositoryId), liveTask))
      .for(running ? 'update' : 'share', { of: tasks });
    if (!row || (running && subject.number === undefined)) return undefined;
    const { original, ledger, discovery, ...fields } = row;
    return { ...fields, turnId: null, sources: citations(discovery?.sources ?? researchSnapshots(original, ledger)) };
  }
  const condition = running ? and(sql`(${turns.initiatorId} is null or workspace_actor_permits(${conversations.ownerId},${turns.initiatorId}))`,eq(turns.state, 'running'), eq(turns.documentFormat, format as DocumentFormat), sql`${turns.leaseUntil} > ${wallTime}`) : eq(turns.state, 'completed');
  const [row] = await db.select({ turnId: turns.id, projectId: conversations.projectId, conversationId: conversations.id, title: conversations.title, locale: turns.locale, reply: turns.reply, discovery: webSearches.evidence })
    .from(turns).innerJoin(conversations, eq(turns.conversationId, conversations.id)).leftJoin(webSearches, and(eq(webSearches.turnId, turns.id), eq(webSearches.ownerId, ownerId)))
    .where(and(eq(conversations.ownerId, ownerId), eq(turns.id, subject.id), condition)).for(running ? 'update' : 'share', { of: turns });
  if (!row) return undefined;
  const { discovery, ...fields } = row;
  return { ...fields, taskId: null, sources: citations(discovery?.sources ?? []) };
}

function citations(sources: NonNullable<Awaited<ReturnType<typeof researchSnapshots>>>): DocumentCitation[] {
  return sources.flatMap(({ citation, url, content, state }) => content && state === 'retrieved' ? [{ citation, title: content.title ?? '', url: content.finalUrl ?? url, sha256: content.sha256 }] : []);
}

async function scopeFor(tx: TaskTransaction, ownerId: string, purpose: Purpose, format: ArtifactFormat) {
  if (purpose.origin === 'generated') return contextFor(tx, ownerId, purpose.subject, purpose.running, format);
  const [conversation] = purpose.conversationId ? await tx.select({ id: conversations.id, projectId: conversations.projectId }).from(conversations)
    .where(and(eq(conversations.ownerId, ownerId), eq(conversations.id, purpose.conversationId))).for('share') : [];
  if (purpose.conversationId && (!conversation || (purpose.projectId && conversation.projectId !== purpose.projectId))) return undefined;
  const projectId = conversation?.projectId ?? purpose.projectId ?? null;
  if (projectId) {
    const [project] = await tx.select({ id: projects.id }).from(projects).where(and(eq(projects.ownerId, ownerId), eq(projects.id, projectId))).for('share');
    if (!project) return undefined;
  }
  if (!conversation && !projectId) return undefined;
  return { conversationId: conversation?.id ?? null, projectId, taskId: null, turnId: null, sources: [] };
}

export const visibleArtifact = and(eq(artifacts.state, 'ready'), or(eq(artifacts.origin, 'upload'), sql`exists (select 1 from task where id = ${artifacts.taskId} and owner_id = ${artifacts.ownerId} and state = 'completed')`,
    sql`exists (select 1 from conversation_turn where id = ${artifacts.turnId} and state = 'completed')`));

export function artifactRepository(db: Database | TaskTransaction, ownerId: string, store?: ArtifactStore) {
  const owned = eq(artifacts.ownerId, ownerId);
  const ready = visibleArtifact;
  const query = () => db.select(item).from(artifacts).leftJoin(artifactExtracts, eq(artifactExtracts.artifactId, artifacts.id)).leftJoin(artifactPdf,eq(artifactPdf.artifactId,artifacts.id)).leftJoin(artifactExtraction,eq(artifactExtraction.artifactId,artifacts.id));
  return {
    async list(scope: Scope & { taskId?: string; turnId?: string }) {
      const filter = and(owned, ready, scope.projectId ? eq(artifacts.projectId, scope.projectId) : undefined, scope.conversationId ? eq(artifacts.conversationId, scope.conversationId) : undefined,
        scope.taskId ? eq(artifacts.taskId, scope.taskId) : undefined, scope.turnId ? eq(artifacts.turnId, scope.turnId) : undefined);
      return (await query().where(filter).orderBy(desc(artifacts.createdAt), artifacts.id).limit(artifactLimits.count)).map(toMetadata);
    },
    canUpload: (scope: Scope) => db.transaction(async (tx)=>Boolean(await scopeFor(tx,ownerId,{origin:'upload',...scope},'text'))),
    async evidence(id: string, subject: DocumentSubject) {
      const [scope] = subject.lane === 'task'
        ? await db.select({ receipts: taskAttempts.documentPages, projectId: tasks.projectId, conversationId: tasks.conversationId, ids: tasks.attachmentIds })
          .from(tasks).innerJoin(taskAttempts, eq(tasks.id, taskAttempts.taskId))
          .where(and(eq(tasks.ownerId,ownerId),eq(tasks.id,subject.id),eq(taskAttempts.number,subject.number ?? 0)))
        : await db.select({ receipts: turns.documentPages, projectId: conversations.projectId, conversationId: conversations.id, ids: turns.attachmentIds })
          .from(turns).innerJoin(conversations,eq(turns.conversationId,conversations.id))
          .where(and(eq(conversations.ownerId,ownerId),eq(turns.id,subject.id)));
      const receipt = scope?.receipts?.find(source => source.id === id);
      if (!scope?.ids.includes(id) || !receipt?.sha256 || !receipt.fragments?.length) return;
      const pages = await db.select({ filename: artifacts.filename, page: artifactPdfPages.number, text: artifactPdfPages.text })
        .from(artifacts).innerJoin(artifactPdfPages,eq(artifactPdfPages.artifactId,artifacts.id))
        .where(and(owned,ready,eq(artifacts.id,id),eq(artifacts.sha256,receipt.sha256),eq(artifacts.origin,'upload'),
          inArray(artifactPdfPages.number,receipt.pages), attachmentScope(scope)));
      if (!pages[0]) return;
      const excerpts = [];
      for (const { page, start, end, digest } of receipt.fragments) {
        const text = pages.find(row => row.page === page)?.text.slice(start,end);
        if (!text || createHash('sha256').update(text).digest('hex') !== digest) return;
        excerpts.push({ page, start, end, text });
      }
      return { filename: pages[0].filename, excerpts };
    },
    async pdfPage(id:string, number:number) {
      const [row]=await db.select({ id:artifacts.id, filename:artifacts.filename, sha256:artifacts.sha256, projectId:artifacts.projectId, number:artifactPdfPages.number, text:artifactPdfPages.text, imageOnly:artifactPdfPages.imageOnly, pages:artifactPdf.pageCount,ocrLanguage:artifactPdfPages.ocrLanguage }).from(artifacts)
        .innerJoin(artifactPdf,eq(artifactPdf.artifactId,artifacts.id)).innerJoin(artifactPdfPages,eq(artifactPdfPages.artifactId,artifacts.id)).where(and(owned,ready,eq(artifacts.id,id),eq(artifactPdfPages.number,number)));
      if(row||number!==1) return row;
      const [image]=await db.select({id:artifacts.id,filename:artifacts.filename,sha256:artifacts.sha256,projectId:artifacts.projectId,text:artifactExtracts.excerpt,ocrLanguage:sql<Locale>`${artifactExtraction.language}`})
        .from(artifacts).innerJoin(artifactExtracts,eq(artifactExtracts.artifactId,artifacts.id)).innerJoin(artifactExtraction,eq(artifactExtraction.artifactId,artifacts.id))
        .where(and(owned,ready,eq(artifacts.id,id),inArray(artifacts.format,['png','jpeg']),eq(artifactExtraction.state,'completed')));
      return image?{...image,number:1,pages:1,imageOnly:false}:undefined;
    },
    async searchPdf(projectId:string, terms:string):Promise<PdfSearchResult[]> {
      const words=sql`websearch_to_tsquery('simple'::regconfig,${terms})`;
      const vector=sql`to_tsvector('simple'::regconfig,${artifactPdfPages.text})`;
      const scoped=and(owned,ready,eq(artifacts.projectId,projectId));
      const found=await db.select({id:artifacts.id, filename:artifacts.filename, page:artifactPdfPages.number,
        excerpt:sql<string>`left(ts_headline('simple'::regconfig,${artifactPdfPages.text},${words},'StartSel=[,StopSel=],MaxFragments=1,MinWords=4,MaxWords=32'),540)`,
      }).from(artifacts).innerJoin(artifactPdfPages,eq(artifactPdfPages.artifactId,artifacts.id))
        .where(and(scoped,sql`${vector} @@ ${words}`))
        .orderBy(sql`ts_rank(${vector},${words}) desc`,desc(artifacts.createdAt),asc(artifactPdfPages.number)).limit(pdfLimits.resultCount);
      if(found.length===pdfLimits.resultCount) return found;
      const images=await db.select({id:artifacts.id,filename:artifacts.filename,page:sql<number>`1`,
        excerpt:sql<string>`left(ts_headline('simple'::regconfig,${artifactExtracts.excerpt},${words},'StartSel=[,StopSel=],MaxFragments=1,MinWords=4,MaxWords=32'),540)`,
      }).from(artifacts).innerJoin(artifactExtracts,eq(artifactExtracts.artifactId,artifacts.id)).where(and(scoped,inArray(artifacts.format,['png','jpeg']),sql`to_tsvector('simple'::regconfig,${artifactExtracts.excerpt}) @@ ${words}`)).orderBy(desc(artifacts.createdAt),artifacts.id).limit(pdfLimits.resultCount-found.length);
      return [...found,...images];
    },
    context: (subject: DocumentSubject, running: boolean, format: ArtifactFormat) => db.transaction((tx) => contextFor(tx, ownerId, subject, running, format)),
    async create(purpose: Purpose, file: UploadedFile): Promise<ArtifactMetadata | 'idempotencyConflict' | 'notFound' | 'invalid' | 'busy' | 'unexpected' | 'forbidden'> {
      if ((purpose.origin==='upload' && file.format==='pdf') !== !!file.pdf || (file.pdf && !pdfExtractionSchema.safeParse(file.pdf).success)) return 'invalid';
      if (!store || artifactFormatFromName(file.filename) !== file.format || (purpose.origin === 'upload' && !artifactUploadFormatSchema.safeParse(file.format).success) || !file.bytes.byteLength || file.bytes.byteLength > artifactLimits.bytes) return 'invalid';
      const reserved = await db.transaction(async (tx) => {
        const [owner] = await tx.select({ id: workspaces.ownerId }).from(workspaces).where(eq(workspaces.ownerId, ownerId)).for('no key update');
        if (!owner) return 'notFound' as const;
        const scope = await scopeFor(tx, ownerId, purpose, file.format);
        if (!scope) return 'notFound' as const;
        if (purpose.origin === 'upload' && purpose.requestId) {
          const [prior] = await tx.select({ ...item, state:artifacts.state, actor:artifacts.uploaderId }).from(artifacts)
            .leftJoin(artifactExtracts,eq(artifactExtracts.artifactId,artifacts.id))
            .leftJoin(artifactPdf,eq(artifactPdf.artifactId,artifacts.id))
            .leftJoin(artifactExtraction,eq(artifactExtraction.artifactId,artifacts.id))
            .where(and(owned,eq(artifacts.uploadRequestId,purpose.requestId)));
          if (prior) {
            const {state,actor,...metadata}=prior;
            if (actor !== (purpose.uploaderId ?? null) || prior.conversationId !== scope.conversationId ||
                prior.projectId !== scope.projectId || prior.filename !== file.filename || prior.format !== file.format ||
                prior.sha256 !== checksum(file.bytes)) return 'idempotencyConflict' as const;
            if(state==='removed') return 'notFound' as const;
            return state==='ready' ? {existing:toMetadata(metadata)} : 'busy' as const;
          }
        }
        const provenance = file.provenance ?? [];
        if (provenance.some((source) => !scope.sources.some((current) => current.citation === source.citation && current.url === source.url && current.sha256 === source.sha256 && current.title === source.title))) return 'invalid' as const;
        if (purpose.origin === 'generated') {
          const [existing] = await tx.select({ ...item, state: artifacts.state }).from(artifacts).leftJoin(artifactExtracts, eq(artifactExtracts.artifactId, artifacts.id)).leftJoin(artifactPdf,eq(artifactPdf.artifactId,artifacts.id)).leftJoin(artifactExtraction,eq(artifactExtraction.artifactId,artifacts.id))
            .where(and(owned, scope.taskId ? eq(artifacts.taskId, scope.taskId) : eq(artifacts.turnId, scope.turnId!), eq(artifacts.format, file.format), sql`${artifacts.state} <> 'removed'`));
          if (existing) { const { state, ...metadata } = existing; return state === 'ready' ? { existing: toMetadata(metadata) } : 'busy' as const; }
        }
        const { rows } = await tx.execute<{ count: number; bytes: number }>(sql`select count(*)::int as count, coalesce(sum(bytes),0)::int as bytes from artifact where ${owned} and state <> 'removed'`);
        if (!rows[0] || rows[0].count >= artifactLimits.count || rows[0].bytes + file.bytes.byteLength > artifactLimits.ownerBytes) return 'busy' as const;
        const [row] = await tx.insert(artifacts).values({ ownerId, taskId: scope.taskId, conversationId: scope.conversationId, turnId: scope.turnId, projectId: scope.projectId, provenance,
          origin: purpose.origin, uploadRequestId:purpose.origin==='upload'?purpose.requestId:undefined, uploaderId:purpose.origin==='upload'?purpose.uploaderId:undefined, filename: file.filename, format: file.format, bytes: file.bytes.byteLength, sha256: checksum(file.bytes), createdAt: wallTime,
        }).returning({ id: artifacts.id });
        return row ?? 'unexpected' as const;
      });
      if (typeof reserved === 'string') return reserved;
      if ('existing' in reserved) return reserved.existing;
      const identity = and(owned, eq(artifacts.id, reserved.id));
      let denied=false;
      try {
        const committed = await db.transaction(async (tx) => {
          if (!await scopeFor(tx, ownerId, purpose, file.format)) return false;
          const [row] = await tx.select({ id: artifacts.id }).from(artifacts).where(and(identity, eq(artifacts.state, 'staging'))).for('update');
          if (!row) return false;
          if (!await admitService(tx,ownerId,'artifact_bytes',`artifact:${row.id}`,file.bytes.byteLength)) throw new ArtifactAdmissionDenied();
          if (purpose.origin==='generated' && !await admitService(tx,ownerId,'generated_document',`document:${row.id}`)) throw new ArtifactAdmissionDenied();
          await store.put(reserved.id, file.bytes,ownerId);
          await tx.update(artifacts).set({ state: 'ready' }).where(identity);
          const excerpt = file.excerpt?.replace(/\0/gu, '').slice(0, artifactLimits.preview).trim();
          if (excerpt) await tx.insert(artifactExtracts).values({ artifactId: row.id, excerpt });
          if (file.pdf) {
            await tx.insert(artifactPdf).values({artifactId:row.id,pageCount:file.pdf.pageCount,status:file.pdf.status,imagePages:file.pdf.pages.filter(({imageOnly})=>imageOnly).length});
            await tx.insert(artifactPdfPages).values(file.pdf.pages.map((page)=>({artifactId:row.id,...page})));
          }
          return true;
        });
        if (committed) {
          const [entry] = await query().where(and(identity, eq(artifacts.state, 'ready')));
          return entry ? toMetadata(entry) : 'notFound';
        }
      } catch(error) { denied=error instanceof ArtifactAdmissionDenied; }
      await db.update(artifacts).set({ state: 'removed' }).where(and(identity, eq(artifacts.state, 'staging')));
      await purgeRemoved(db, store, reserved.id).catch(() => undefined);
      return denied?'forbidden':'unexpected';
    },
    async read(id: string) {
      if (!store) return undefined;
      const [row] = await db.select({ ...item, excerpt: artifactExtracts.excerpt }).from(artifacts).leftJoin(artifactExtracts, eq(artifactExtracts.artifactId, artifacts.id)).leftJoin(artifactPdf,eq(artifactPdf.artifactId,artifacts.id)).leftJoin(artifactExtraction,eq(artifactExtraction.artifactId,artifacts.id)).where(and(owned, eq(artifacts.id, id), ready));
      if (!row) return undefined;
      const bytes = await store.get(row.id, row.bytes,ownerId);
      if (!bytes || bytes.byteLength !== row.bytes || checksum(bytes) !== row.sha256) return undefined;
      const { excerpt, ...metadata } = row;
      return { metadata: toMetadata(metadata), bytes, excerpt };
    },
    async remove(id: string) {
      if (!store) return false;
      const [row] = await db.update(artifacts).set({ state: 'removed' }).where(and(owned, eq(artifacts.id, id), ready)).returning({ id: artifacts.id });
      if (!row) return false;
      await purgeRemoved(db, store, row.id).catch(() => undefined);
      return true;
    },
  };
}

async function purgeRemoved(db: Database | TaskTransaction, store: ArtifactStore, id: string) {
  const [row] = await db.select({ id: artifacts.id, ownerId:artifacts.ownerId }).from(artifacts).where(and(eq(artifacts.id, id), eq(artifacts.state, 'removed')));
  if (!row) return;
  await store.remove(id,row.ownerId);
  await db.transaction(async (tx) => {
    await tx.delete(artifacts).where(and(eq(artifacts.id, id), eq(artifacts.state, 'removed')));
    await tx.delete(artifactDeletion).where(eq(artifactDeletion.id, id));
  });
}

export async function collectArtifacts(db: Database, store: ArtifactStore, days: number, ownerId?:string) {
  const pending = await db.transaction(async (tx) => {
    const inactive = and(eq(artifacts.origin, 'generated'), or(sql`exists (select 1 from task where id = ${artifacts.taskId} and owner_id = ${artifacts.ownerId} and state in ('failed','cancelled'))`,
      sql`exists (select 1 from conversation_turn where id = ${artifacts.turnId} and state = 'failed')`));
    const due = or(eq(artifacts.state, 'removed'), and(eq(artifacts.state, 'staging'), sql`${artifacts.createdAt} < ${wallTime} - interval '10 minutes'`), inactive,
      days > 0 ? and(eq(artifacts.state, 'ready'), sql`${artifacts.createdAt} < ${wallTime} - (${days} * interval '1 day')`) : undefined);
    const rows = await tx.select({ id: artifacts.id }).from(artifacts).where(and(due,ownerId?eq(artifacts.ownerId,ownerId):undefined)).orderBy(artifacts.createdAt).limit(16).for('update', { skipLocked: true });
    if (rows.length) await tx.update(artifacts).set({ state: 'removed' }).where(inArray(artifacts.id, rows.map(({ id }) => id)));
    return rows;
  });
  for (const { id } of pending) await purgeRemoved(db, store, id).catch(() => undefined);
  const detached = await db.select({ id: artifactDeletion.id, ownerId:artifactDeletion.ownerId }).from(artifactDeletion).where(ownerId?eq(artifactDeletion.ownerId,ownerId):undefined).orderBy(artifactDeletion.requestedAt).limit(16);
  for (const { id,ownerId } of detached) {
    try { await store.remove(id,ownerId??undefined); await db.delete(artifactDeletion).where(eq(artifactDeletion.id, id)); }
    catch { }
  }
}

export function documentReceipts(files: ArtifactContext[]): DocumentPages[] {
  return files.flatMap(({ id, pages, omitted, unreadable, ocrPages, sha256, fragments }) => pages ? [{
    id, pages, sha256, fragments, omitted: omitted ?? [], unreadable: unreadable ?? [], ocrPages: ocrPages ?? [],
  }] : []);
}

function evidenceWindows(text: string, terms: Set<string>, budget: number) {
  const range = (at: number, size: number) => {
    let start = Math.max(0, Math.min(text.length - size, at - Math.floor(size / 3)));
    let end = Math.min(text.length, start + size);
    if (/[\uDC00-\uDFFF]/u.test(text.charAt(start))) start++;
    if (/[\uD800-\uDBFF]/u.test(text.charAt(end - 1))) end--;
    return { start, end };
  };
  if (!terms.size || text.length <= budget) return [range(0,budget)];
  const hits: { index: number; word: string }[] = [];
  let best = 0;
  let center = 0;
  for (const token of text.matchAll(/[\p{L}\p{N}]+/gu)) {
    const word = token[0].toLowerCase();
    if (!terms.has(word)) continue;
    const index = token.index;
    hits.push({ index, word });
    while (hits[0] && index - hits[0].index > Math.min(160, budget / 2)) hits.shift();
    const first = hits[0]!.index;
    const score = new Set(hits.map(hit => hit.word)).size * 200 - (index - first);
    if (score > best) {
      best = score;
      center = Math.floor((first + index) / 2);
    }
  }
  const primary = range(center, budget);
  let complement: { at: number; score: number } | undefined;
  for (const line of text.matchAll(/[^\r\n]+/gu)) {
    const words = line[0].toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
    const score = new Set(words.filter(word => terms.has(word))).size;
    if (!score || score < (complement?.score ?? 0)) continue;
    for (const amount of line[0].matchAll(/(?:[€$£₩]\s*\d[\d.,]*|\d[\d.,]*[ \t]*(?:[€$£₩%]|\p{L}+))/gu)) {
      const at = line.index + amount.index;
      if (at >= primary.start && at + amount[0].length <= primary.end) continue;
      complement = { at, score };
    }
  }
  if (!complement) return [primary];
  const width = Math.min(440, Math.floor(budget * 0.4));
  const extra = range(complement.at, width);
  const main = range(center, budget - width - 16);
  return [main, extra].sort((a,b) => a.start - b.start);
}

function attachmentScope(scope: { conversationId?: string | null; projectId?: string | null }) {
  return or(
    scope.conversationId ? eq(artifacts.conversationId, scope.conversationId) : undefined,
    scope.projectId ? and(eq(artifacts.projectId, scope.projectId), isNull(artifacts.conversationId)) : undefined,
  ) ?? sql`false`;
}

export async function attachedContext(db: Pick<Database, 'select'>, ownerId: string, scope: { conversationId?: string | null; projectId?: string | null }, ids: string[], prompt = ''): Promise<ArtifactContext[]> {
  if (!ids.length) return [];
  const rows = await db.select({ id: artifacts.id, filename: artifacts.filename, excerpt: artifactExtracts.excerpt, format:artifacts.format, sha256:artifacts.sha256 }).from(artifacts)
    .leftJoin(artifactExtracts, eq(artifactExtracts.artifactId, artifacts.id))
    .where(and(eq(artifacts.ownerId, ownerId), eq(artifacts.state, 'ready'), eq(artifacts.origin, 'upload'), inArray(artifacts.id, ids),
      attachmentScope(scope),
    ));
  const eligible = rows.filter(({format})=>format==='pdf').map(({id})=>id);
  const keywords = (prompt.match(/[\p{L}\p{N}]{2,40}/gu) ?? []).slice(0,16).filter(word=>word.length>2 || /\p{Script=Hangul}/u.test(word));
  const terms=keywords.join(' OR ');
  const rank = terms ? sql`ts_rank(to_tsvector('simple'::regconfig,${artifactPdfPages.text}),websearch_to_tsquery('simple'::regconfig,${terms})) desc` : undefined;
  const found = eligible.length ? await db.select({id:artifactPdfPages.artifactId,number:artifactPdfPages.number,ocrLanguage:artifactPdfPages.ocrLanguage,text:artifactPdfPages.text}).from(artifactPdfPages)
    .where(inArray(artifactPdfPages.artifactId,eligible)).orderBy(...(rank?[rank]:[]),asc(artifactPdfPages.number)) : [];
  return ids.flatMap((id)=>rows.filter((row)=>row.id===id).flatMap(({filename,excerpt,format,sha256})=>{
    if(isStillImage(format)) return [{id,filename,image:format,excerpt:'',sha256}];
    if (format!=='pdf') return excerpt ? [{id,filename,excerpt:excerpt.slice(0,artifactLimits.promptExcerpt),...(format==='wav'?{sha256}: {})}] : [];
    const all=found.filter(page=>page.id===id);
    const readable=all.filter(page=>page.text.trim());
    const selected=readable.slice(0,4).sort((a,b)=>a.number-b.number);
    if(!selected.length)return [];
    const pages=selected.map(page=>page.number);
    const unreadable=all.filter(page=>!page.text.trim()).map(page=>page.number);
    const omitted=readable.slice(4).map(page=>page.number).sort((a,b)=>a-b);
    const ocrPages=selected.filter(page=>page.ocrLanguage).map(page=>page.number);
    const budget=Math.floor(artifactLimits.promptExcerpt/selected.length)-12;
    const words = new Set(keywords.map(word => word.toLowerCase()));
    const fragments: NonNullable<DocumentPages['fragments']> = [];
    const parts = selected.map(page => {
      const marker = '[p. ' + page.number + '] ';
      return evidenceWindows(page.text, words, budget).map(({ start, end }) => {
        const content = page.text.slice(start, end);
        fragments.push({ page: page.number, start, end, digest: createHash('sha256').update(content).digest('hex') });
        return marker + content;
      }).join('\n[…]\n');
    });
    return [{id,filename,excerpt:parts.join('\n'),fragments,pages,unreadable,omitted,ocrPages,sha256,
      ...(selected.length===1 && selected[0]?.ocrLanguage?{ocrLanguage:selected[0].ocrLanguage}:{})}];
  }));
}