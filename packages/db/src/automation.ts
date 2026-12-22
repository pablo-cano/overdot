import { createHash, randomUUID } from 'node:crypto';
import { modelProvider, permitsModel, type Locale, type OpenAIModel } from '@overdot/core';
import { automationFieldsSchema, automationLimits, validResearchAutomation, type AutomationAction, type AutomationFields, type AutomationSnapshot, type Occurrence } from '@overdot/core/automation';
import { dueOccurrences, nextOccurrence } from '@overdot/core/recurrence';
import { and, asc, count, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import type { Database } from './database';
import { effectiveAccountModels } from './model-control';
import { projectExists, readProjectScope, scopeColumns } from './projects';
import { agents, automationOccurrences, automations, modelProviders, tasks, workspaces } from './schema';
import { wallTime, type TaskTransaction } from './task-storage';
import { enqueueTask } from './tasks';

type Definition = typeof automations.$inferSelect;
type Fallback = (ownerId: string) => readonly OpenAIModel[];
const owned = (ownerId: string, id: string) => and(eq(automations.ownerId, ownerId), eq(automations.id, id));
const field = (ms: number | null) => ms === null ? null : new Date(ms);
const snapshot = ({ id, version, nextAt, cancelledAt, emitted, locale, projectId, includeKnowledge, name, agentId, objective, researchUrls, timeZone, rule, missed, maxRuns, toolLimit, maxChildren, enabled }: Definition): AutomationSnapshot => ({
  id, version, nextAt: nextAt?.toISOString() ?? null, cancelledAt: cancelledAt?.toISOString() ?? null, emitted, locale,
  project: readProjectScope({ projectId, includeKnowledge }), name, agentId, objective, timeZone, rule, missed, maxRuns, toolLimit, maxChildren, enabled,
  ...(researchUrls.length > 0 && { researchUrls }),
});

async function clock(tx: TaskTransaction) {
  const { rows } = await tx.execute<{ milliseconds: string }>(sql`select floor(extract(epoch from ${wallTime}) * 1000)::bigint as milliseconds`);
  return new Date(Number(rows[0]!.milliseconds));
}

function plan(values: Pick<AutomationFields, 'rule' | 'timeZone'>, anchor: Date, now: Date) {
  const next = nextOccurrence(values.rule, values.timeZone, anchor.getTime(), now.getTime());
  return values.rule.kind === 'once' && next !== null && next - now.getTime() > automationLimits.oneTimeDays * 86400_000 ? null : field(next);
}

async function scopeAllowed(tx: TaskTransaction, ownerId: string, values: AutomationFields, researchEnabled: boolean) {
  if (values.researchUrls && !researchEnabled) return 'forbidden';
  if (!validResearchAutomation(values)) return 'invalid';
  const [agent] = await tx.select({ knowledge: agents.knowledgeAccess, provider: agents.provider, children: agents.maxChildren }).from(agents)
    .where(and(eq(agents.ownerId, ownerId), eq(agents.id, values.agentId)));
  if (!agent || (values.project && !await projectExists(tx, ownerId, values.project.projectId))) return 'notFound';
  if (values.project?.includeKnowledge && (!agent.knowledge || (agent.provider === 'deterministic' && !(values.maxChildren && agent.children)))) return 'invalid';
  return null;
}

async function eligibleModels(tx: TaskTransaction, ownerId: string, fallback: Fallback, liveReady: boolean) {
  const [policy] = await tx.select({ state: modelProviders.connection, credentialPresent: modelProviders.credentialPresent }).from(modelProviders).where(eq(modelProviders.id, 'openai'));
  const openAIReady = liveReady && (!policy || (policy.state === 'ready' && policy.credentialPresent));
  return (await effectiveAccountModels(tx, ownerId, openAIReady ? fallback(ownerId) : [])).filter((entry) => modelProvider(entry) !== 'openai' || openAIReady);
}

const occurrenceColumns = {
  id: automationOccurrences.id, automationId: automationOccurrences.automationId, dueAt: automationOccurrences.dueAt, createdAt: automationOccurrences.createdAt,
  taskId: automationOccurrences.taskId, taskState: tasks.state, outcome: automationOccurrences.outcome,
};
const toOccurrence = ({ id, automationId, dueAt, createdAt, taskId, taskState, outcome }: Omit<Occurrence, 'dueAt' | 'createdAt'> & { dueAt: Date | null; createdAt: Date }): Occurrence => ({
  id, automationId, dueAt: dueAt?.toISOString() ?? null, createdAt: createdAt.toISOString(), taskId, taskState, outcome,
});

function findOccurrence(tx: TaskTransaction, row: Definition, key: string) {
  return tx.select(occurrenceColumns).from(automationOccurrences).leftJoin(tasks, eq(tasks.id, automationOccurrences.taskId))
    .where(and(eq(automationOccurrences.ownerId, row.ownerId), eq(automationOccurrences.automationId, row.id), eq(automationOccurrences.key, key)));
}

async function record(tx: TaskTransaction, row: Definition, key: string, dueAt: Date | null, outcome: Occurrence['outcome'], task?: { id: string; state: Occurrence['taskState'] }, id = randomUUID()) {
  const [saved] = await tx.insert(automationOccurrences).values({ id, automationId: row.id, ownerId: row.ownerId, key, dueAt, outcome, taskId: task?.id })
    .onConflictDoNothing({ target: [automationOccurrences.automationId, automationOccurrences.key] }).returning();
  return saved ? toOccurrence({ ...saved, taskState: task?.state ?? null }) : undefined;
}

async function emit(tx: TaskTransaction, row: Definition, key: string, dueAt: Date | null, fallback: Fallback, liveReady: boolean, researchEnabled: boolean, eventData?:Record<string,unknown>) {
  const [existing] = await findOccurrence(tx, row, key);
  if (existing) return toOccurrence(existing);
  if (row.researchUrls.length && !researchEnabled) return record(tx, row, key, dueAt, 'blocked');
  const [{ active } = { active: 0 }] = await tx.select({ active: count() }).from(automationOccurrences).innerJoin(tasks, eq(tasks.id, automationOccurrences.taskId))
    .where(and(eq(automationOccurrences.automationId, row.id), sql`${tasks.state} not in ('failed','completed','cancelled')`));
  if (active >= automationLimits.pending) return record(tx, row, key, dueAt, 'busy');
  const id = randomUUID();
  const models = await eligibleModels(tx, row.ownerId, fallback, liveReady);
  const result = await enqueueTask(tx, row.ownerId, { eventData,requestId: id, agentId: row.agentId, objective: row.objective, locale: row.locale,
    project: readProjectScope(row) ?? undefined, researchUrls: row.researchUrls.length ? row.researchUrls : undefined,
  }, (choice) => permitsModel(choice, models), row);
  if ('error' in result) return record(tx, row, key, dueAt, 'blocked', undefined, id);
  const saved = await record(tx, row, key, dueAt, 'enqueued', result, id);
  if (!saved) throw new Error('Occurrence identity collided after task creation.');
  row.emitted++;
  return saved;
}

export function automationRepository(db: Database, ownerId: string) {
  return {
    async list() {
      const [rows, archived] = await Promise.all([
        db.select().from(automations).where(and(eq(automations.ownerId, ownerId), isNull(automations.cancelledAt))).orderBy(asc(automations.name), asc(automations.id)).limit(automationLimits.definitions),
        db.select().from(automations).where(and(eq(automations.ownerId, ownerId), isNotNull(automations.cancelledAt))).orderBy(desc(automations.cancelledAt)).limit(8),
      ]);
      return [...rows, ...archived].map(snapshot);
    },
    async find(id: string) {
      const [row] = await db.select().from(automations).where(owned(ownerId, id));
      if (!row) return undefined;
      const history = await db.select(occurrenceColumns).from(automationOccurrences).leftJoin(tasks, eq(tasks.id, automationOccurrences.taskId))
        .where(and(eq(automationOccurrences.ownerId, ownerId), eq(automationOccurrences.automationId, id))).orderBy(desc(automationOccurrences.createdAt), desc(automationOccurrences.id)).limit(40);
      return { automation: snapshot(row), history: history.map(toOccurrence) };
    },
    async create(requestId: string, values: AutomationFields, locale: Locale, researchEnabled = false, expectedFirst?: string) {
      return db.transaction(async (tx) => {
        const input = automationFieldsSchema.parse(values);
        const [workspace] = await tx.select({ id: workspaces.ownerId }).from(workspaces).where(eq(workspaces.ownerId, ownerId)).for('no key update');
        if (!workspace) return 'notFound' as const;
        const signature = createHash('sha256').update(JSON.stringify(input)).digest('hex');
        const [existing] = await tx.select().from(automations).where(and(eq(automations.ownerId, ownerId), eq(automations.requestId, requestId)));
        if (existing) return existing.signature === signature ? snapshot(existing) : 'idempotencyConflict' as const;
        const [{ active } = { active: 0 }] = await tx.select({ active: count() }).from(automations).where(and(eq(automations.ownerId, ownerId), isNull(automations.cancelledAt)));
        if (active >= automationLimits.definitions) return 'busy' as const;
        const denied = await scopeAllowed(tx, ownerId, input, researchEnabled);
        if (denied) return denied;
        const anchorAt = await clock(tx);
        const nextAt = plan(input, anchorAt, anchorAt);
        if (expectedFirst && nextAt?.getTime() !== Date.parse(expectedFirst)) return 'revisionConflict' as const;
        if(input.missed.kind==='skip' && input.missed.until && (!nextAt || nextAt.getTime()>Date.parse(input.missed.until))) return 'invalid' as const;
        if (!nextAt && input.rule.kind !== 'event') return 'invalid' as const;
        const { project, ...fields } = input;
        const [row] = await tx.insert(automations).values({ ...fields, ...scopeColumns(project ?? undefined), ownerId, requestId, signature, locale, anchorAt, nextAt: input.enabled ? nextAt : null }).returning();
        return snapshot(row!);
      });
    },
    async change(id: string, action: AutomationAction, fallback: Fallback = () => [], researchEnabled = false) {
      return db.transaction(async (tx) => {
        const [row] = await tx.select().from(automations).where(owned(ownerId, id)).for('update');
        if (!row) return 'notFound' as const;
        if (action.action === 'run') {
          const key = `manual:${action.requestId}`;
          const [existing] = await findOccurrence(tx, row, key);
          if (existing) return { occurrence: toOccurrence(existing) };
          if (row.cancelledAt || row.emitted >= row.maxRuns) return 'busy' as const;
          const occurrence = await emit(tx, row, key, null, fallback, true, researchEnabled);
          if (!occurrence) throw new Error('Missing manual occurrence.');
          const exhausted = row.emitted >= row.maxRuns;
          await tx.update(automations).set({ emitted: row.emitted, ...(exhausted && { enabled: false, nextAt: null }) }).where(owned(ownerId, id));
          return { occurrence };
        }
        if (row.version !== action.version) return 'revisionConflict' as const;
        if (row.cancelledAt) return 'busy' as const;
        const now = await clock(tx);
        const version = row.version + 1;
        if (action.action === 'remove' || (action.action === 'toggle' && !action.enabled)) {
          const [saved] = await tx.update(automations).set({ enabled: false, nextAt: null, ...(action.action === 'remove' && { cancelledAt: now }), version }).where(owned(ownerId, id)).returning();
          return { automation: snapshot(saved!) };
        }
        const fields = action.action === 'edit' ? automationFieldsSchema.parse(action.values) : { ...snapshot(row), enabled: action.enabled };
        const denied = await scopeAllowed(tx, ownerId, fields, researchEnabled);
        if (denied) return denied;
        const timingChanged = fields.timeZone !== row.timeZone || JSON.stringify(fields.rule) !== JSON.stringify(automationFieldsSchema.shape.rule.parse(row.rule));
        const anchorAt = timingChanged ? now : row.anchorAt;
        const nextAt = !timingChanged && row.enabled && fields.enabled ? row.nextAt : plan(fields, anchorAt, now);
        if (fields.missed.kind==='skip' && fields.missed.until && fields.enabled && (!nextAt || nextAt.getTime()>Date.parse(fields.missed.until))) return 'invalid' as const;
        if (fields.maxRuns < row.emitted || (fields.enabled && fields.maxRuns === row.emitted) || (fields.rule.kind !== 'event' && (timingChanged || fields.enabled) && !nextAt)) return 'invalid' as const;
        const { project, name, agentId, objective, researchUrls, timeZone, rule, missed, maxRuns, toolLimit, maxChildren, enabled } = fields;
        const [saved] = await tx.update(automations).set({ ...scopeColumns(project ?? undefined), name, agentId, objective, researchUrls: researchUrls ?? [], timeZone, rule, missed, maxRuns, toolLimit, maxChildren, enabled, version, anchorAt, nextAt: enabled ? nextAt : null })
          .where(owned(ownerId, id)).returning();
        return { automation: snapshot(saved!) };
      });
    },
  };
}

export async function deliverEvent(db:Database,fallback:Fallback,liveReady:boolean,research:boolean){
 return db.transaction(async tx=>{
 const [event]=(await tx.execute<{owner:string;binding:string;request:string;automation:string;version:number;payload:Record<string,unknown>}>(sql`select d.payload,b.owner_id as owner,b.id as binding,d.request_id as request,b.automation_id as automation,b.version from event_delivery d join event_binding b on b.id=d.binding_id
 where not d.processed order by d.created_at limit 1 for update of d skip locked`)).rows;
 if(!event)return false;
 const [row]=await tx.select().from(automations).where(owned(event.owner,event.automation)).for('update');
 if(row?.enabled&&row.version===event.version&&!row.cancelledAt&&row.emitted<row.maxRuns){
 await emit(tx,row,'event:'+event.binding+':'+event.request,null,fallback,liveReady,research,Object.keys(event.payload).length?event.payload:undefined);
 await tx.update(automations).set({emitted:row.emitted,...(row.emitted>=row.maxRuns?{enabled:false,nextAt:null}:{})}).where(owned(event.owner,event.automation));
 }
 await tx.execute(sql`update event_delivery set processed=true where binding_id=${event.binding} and request_id=${event.request}`);
 return true;
 });
}

export function automationScheduler(db: Database) {
  return async (fallback: Fallback = () => [], liveReady = false, researchEnabled = false) => db.transaction(async (tx) => {
    const [row] = await tx.select().from(automations).where(sql`${automations.nextAt} <= ${wallTime}`).orderBy(asc(automations.nextAt), asc(automations.id)).limit(1).for('update', { skipLocked: true });
    if (!row?.nextAt) return false;
    const now = await clock(tx);
    const { due, skipped, next } = dueOccurrences(row.rule, row.timeZone, row.anchorAt.getTime(), row.nextAt.getTime(), now.getTime(), row.missed);
    const key = (dueAt: Date) => `scheduled:${dueAt.toISOString()}`;
    if (skipped !== null) {
      const date = new Date(skipped);
      await record(tx, row, key(date), date, 'missed');
    }
    for (const ms of due) {
      if (row.emitted >= row.maxRuns) break;
      const date = new Date(ms);
      await emit(tx, row, key(date), date, fallback, liveReady, researchEnabled);
    }
    const enabled = next !== null && row.emitted < row.maxRuns;
    await tx.update(automations).set({ enabled, nextAt: enabled ? field(next) : null, emitted: row.emitted }).where(eq(automations.id, row.id));
    return true;
  });
}
