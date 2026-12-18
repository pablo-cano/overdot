import { createHash } from 'node:crypto';
import { projectLimits, publicSearchQuery, searchEvidenceSchema, searchHitsSchema, searchLimits, sourceContent, type ResearchSource, type SearchEvidence, type SearchHit, type SourceContent } from '@overdot/core';
import { and, eq, sql } from 'drizzle-orm';
import type { Database } from './database';
import { conversations, knowledgeEntries, taskAttempts, tasks, turns, webSearches } from './schema';
import { workspaceActorAllowed } from './workspace-authority';
import { researchSnapshots } from './research';
import { admitService } from './service-policy';
import { wallTime, type TaskTransaction } from './task-storage';

export type DiscoverySubject = { ownerId: string; id: string; lane: 'task'; number: number } | { ownerId: string; id: string; lane: 'turn' };
const target = (subject: Pick<DiscoverySubject, 'lane' | 'id' | 'ownerId'>) => and(eq(webSearches.ownerId, subject.ownerId), eq(subject.lane === 'task' ? webSearches.taskId : webSearches.turnId, subject.id));
const ids = ['S1', 'S2', 'S3'] as const;

async function lockRunning(tx: TaskTransaction, subject: DiscoverySubject) {
  if (subject.lane === 'task') {
    const [row] = await tx.select({ id: tasks.id, initiatorId:tasks.initiatorId }).from(tasks).where(and(eq(tasks.id, subject.id), eq(tasks.ownerId, subject.ownerId), eq(tasks.attemptCount, subject.number), eq(tasks.searchWeb, true), eq(tasks.state, 'running'), sql`${tasks.leaseUntil} > ${wallTime}`)).for('update');
    const [attempt] = row && await workspaceActorAllowed(tx,subject.ownerId,row.initiatorId) ? await tx.select({ dispatched: taskAttempts.dispatchedAt }).from(taskAttempts).where(and(eq(taskAttempts.taskId, subject.id), eq(taskAttempts.number, subject.number))) : [];
    return !!attempt?.dispatched;
  }
  const [row] = await tx.select({ id: turns.id, initiatorId:turns.initiatorId }).from(turns).innerJoin(conversations, eq(turns.conversationId, conversations.id)).where(and(eq(turns.id, subject.id), eq(conversations.ownerId, subject.ownerId), eq(turns.searchWeb, true), eq(turns.state, 'running'), sql`${turns.leaseUntil} > ${wallTime}`)).for('update', { of: turns });
  return !!row && await workspaceActorAllowed(tx,subject.ownerId,row.initiatorId);
}

function selected(hits: SearchHit[]): ResearchSource[] {
  const domains = new Set<string>();
  const diverse: SearchHit[] = [];
  const rest: SearchHit[] = [];
  for (const hit of hits) {
    const host = new URL(hit.url).hostname.replace(/^www\./u, '');
    (domains.has(host) ? rest : diverse).push(hit);
    domains.add(host);
  }
  return [...diverse, ...rest].slice(0, ids.length).map(({ url }, index) => ({ citation: ids[index]!, url, state: 'pending', content: null }));
}

export function discoveryQueue(db: Database) {
  const update = (subject: DiscoverySubject, id: string, change: (evidence: SearchEvidence) => SearchEvidence | null, sourceIndex?:number) => db.transaction(async (tx) => {
    if (!await lockRunning(tx, subject)) return null;
    const where = and(target(subject), eq(webSearches.id, id));
    const [row] = await tx.select({ evidence: webSearches.evidence }).from(webSearches).where(where).for('update');
    const next = row && change(row.evidence);
    if (!next || (sourceIndex!==undefined && !await admitService(tx,subject.ownerId,'public_source',`search:${id}:source:${sourceIndex+1}`))) return null;
    await tx.update(webSearches).set({ evidence: searchEvidenceSchema.parse(next) }).where(where);
    return next;
  });
  return {
    async reserve(subject: DiscoverySubject, value: string) {
      const query = publicSearchQuery.safeParse(value);
      if (!query.success) return null;
      return db.transaction(async (tx) => {
        if (!await lockRunning(tx, subject)) return null;
        await tx.execute(sql`select pg_advisory_xact_lock(331322610, 12)`);
        const { rows } = await tx.execute<{ active: number; total: number; owner: number }>(sql`select
          count(*)::int as total,
          count(*) filter (where owner_id = ${subject.ownerId})::int as owner,
          count(*) filter (where evidence->>'state' in ('searching','retrieving') and created_at > ${wallTime} - interval '45 seconds')::int as active
          from web_search where created_at > ${wallTime} - interval '60 seconds'`);
        const counts = rows[0];
        if (!counts || counts.active >= searchLimits.concurrent || counts.total >= searchLimits.totalPerMinute || counts.owner >= searchLimits.accountsPerMinute) return null;
        const [prior]=await tx.select({id:webSearches.id}).from(webSearches).where(target(subject));
        if(prior || !await admitService(tx,subject.ownerId,'search_query',`search:${subject.lane}:${subject.id}`)) return null;
        const [row] = await tx.insert(webSearches).values({ ownerId: subject.ownerId, ...(subject.lane === 'task' ? { taskId: subject.id } : { turnId: subject.id }),
          evidence: { query: query.data, state: 'searching', error: null, hits: [], sources: [] }, createdAt: wallTime,
        }).onConflictDoNothing().returning({ id: webSearches.id });
        return row?.id ?? null;
      });
    },
    discover(subject: DiscoverySubject, id: string, value: SearchHit[], error: SearchEvidence['error']) {
      const hits = searchHitsSchema.parse(value);
      return update(subject, id, (current) => current.state !== 'searching' ? null : { ...current, error, hits, sources: error ? [] : selected(hits), state: error ? 'unavailable' : hits.length ? 'retrieving' : 'completed' });
    },
    async source(subject: DiscoverySubject, id: string, index: number) {
      const result = await update(subject, id, (current) => current.state !== 'retrieving' || current.sources[index]?.state !== 'pending' || current.sources.findIndex(({ state }) => state === 'pending') !== index || current.sources.some(({ state }) => state === 'dispatched')
        ? null : { ...current, sources: current.sources.map((row, i) => i === index ? { ...row, state: 'dispatched' } : row) },index);
      return result?.sources[index] ?? null;
    },
    receive(subject: DiscoverySubject, id: string, index: number, value: SourceContent | null) {
      const content = value === null ? null : sourceContent.parse(value);
      return update(subject, id, (current) => {
        if (current.state !== 'retrieving' || current.sources[index]?.state !== 'dispatched') return null;
        const sources = current.sources.map((row, i): ResearchSource => i !== index ? row : { ...row, content, state: content ? 'retrieved' : 'unavailable' });
        return { ...current, sources, state: sources.some(({ state }) => state === 'pending') ? 'retrieving' : 'completed' };
      });
    },
  };
}

export type DiscoveryQueue = ReturnType<typeof discoveryQueue>;

export function observedSearch(evidence: SearchEvidence | null | undefined, state: string): SearchEvidence | null {
  if (!evidence) return null;
  return (evidence.state === 'searching' || evidence.state === 'retrieving') && state !== 'running'
    ? { ...evidence, state: 'uncertain', sources: evidence.sources.map((row) => row.state === 'dispatched' ? { ...row, state: 'uncertain' } : row) }
    : evidence;
}

export async function searchForTask(db: Pick<Database, 'select'>, ownerId: string, id: string) {
  const [row] = await db.select({ evidence: webSearches.evidence }).from(webSearches).where(target({ ownerId, id, lane: 'task' }));
  return row?.evidence ?? null;
}

async function findResearchDraft(tx:TaskTransaction,ownerId:string,lane:'task'|'turn',id:string){
  const where=target({ownerId,lane,id});
  const [task]=lane==='task'?await tx.select({projectId:tasks.projectId,title:tasks.title,reply:taskAttempts.reply,urls:tasks.researchUrls,ledger:tasks.researchLedger,knowledgeId:tasks.researchKnowledgeId})
    .from(tasks).innerJoin(taskAttempts,and(eq(taskAttempts.taskId,tasks.id),eq(taskAttempts.number,tasks.attemptCount)))
    .where(and(eq(tasks.id,id),eq(tasks.ownerId,ownerId),eq(tasks.state,'completed'),eq(taskAttempts.state,'completed'))).for('update',{of:tasks}):[];
  const [turn]=lane==='turn'?await tx.select({projectId:conversations.projectId,reply:turns.reply}).from(turns).innerJoin(conversations,eq(turns.conversationId,conversations.id))
    .where(and(eq(turns.id,id),eq(conversations.ownerId,ownerId),eq(turns.state,'completed'))).for('update',{of:turns}):[];
  const result=task??turn;
  if(!result?.projectId||!result.reply.trim())return;
  const [search]=await tx.select().from(webSearches).where(where).for('update');
  if(search&&search.evidence.state!=='completed')return;
  const evidence=(search?.evidence.sources??(task?researchSnapshots(task.urls,task.ledger):[])).filter(({state,content})=>state==='retrieved'&&content);
  if(!evidence.length)return;
  const title=(search?.evidence.query??task?.title??'').slice(0,projectLimits.knowledgeTitle).trim();
  if(!title)return;
  const sources=evidence.map(({citation,url,content})=>`[${citation}] ${content?.finalUrl??url}`).join('\n');
  const body=`${result.reply.slice(0,projectLimits.knowledgeBody-sources.length-2)}\n\n${sources}`;
  const digest=createHash('sha256').update(JSON.stringify([ownerId,result.projectId,lane,id,title,body,evidence.map((source)=>source.content?.sha256)])).digest('hex');
  return {projectId:result.projectId,knowledgeId:search?.knowledgeId??task?.knowledgeId,search:!!search,where,title,body,digest};
}

export function previewResearchKnowledge(db:Database,ownerId:string,lane:'task'|'turn',id:string,actorId?:string){
  return db.transaction(async(tx)=>{
    if(!await workspaceActorAllowed(tx,ownerId,actorId))return;
    const draft=await findResearchDraft(tx,ownerId,lane,id);
    if(!draft)return;
    const {knowledgeId,projectId,title,body,digest}=draft;
    return knowledgeId?{state:'saved' as const,id:knowledgeId,projectId}:{state:'draft' as const,title,body,digest};
  });
}

export function saveResearchKnowledge(db:Database,ownerId:string,lane:'task'|'turn',id:string,expected:string,actorId?:string){
  return db.transaction(async(tx)=>{
    if(!await workspaceActorAllowed(tx,ownerId,actorId))return;
    const draft=await findResearchDraft(tx,ownerId,lane,id);
    if(!draft||draft.digest!==expected)return;
    const {knowledgeId,projectId,title,body}=draft;
    if(knowledgeId)return {id:knowledgeId,projectId};
    const [entry]=await tx.insert(knowledgeEntries).values({ownerId,projectId,kind:'document',title,body,source:`overdot:${lane}:${id}`}).returning({id:knowledgeEntries.id,projectId:knowledgeEntries.projectId});
    if(!entry)return;
    if(draft.search)await tx.update(webSearches).set({knowledgeId:entry.id}).where(draft.where);
    else await tx.update(tasks).set({researchKnowledgeId:entry.id}).where(and(eq(tasks.id,id),eq(tasks.ownerId,ownerId)));
    return entry;
  });
}
