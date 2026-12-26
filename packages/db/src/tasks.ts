import {routeText} from './routing';
import {receiptView} from './knowledge';
import { boardLanes, statesInLane, type BoardLane, type TaskFailure, attachmentIds, codingProvider, type DocumentFormat, type Locale, type ProjectScope, type ModelPermission, type TaskSnapshot, type TaskState, type TaskSummary, executionLimits, researchUrlsSchema, scheduleDays, scheduleSchema } from '@overdot/core';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import type { CodingReference } from '@overdot/core/coding';
import { collaboratorIds } from './agent-collaboration';
import { attachedContext } from './artifacts';
import { mayUseAttachments } from '@overdot/core';
import { activeCodingProfile, codingOutcome } from './coding';
import type { Database } from './database';
import { observedSearch, searchForTask } from './discovery';
import { childrenOf } from './delegation';
import { projectExists, readProjectScope, scopeColumns } from './projects';
import { researchSnapshots } from './research';
import { agents, projects, codingRepositories, codingRequests, conversations, taskAttempts, taskEvents, tasks, toolWork } from './schema';
import { admittedAgentInstructions } from './skills';
import { workspaceActorAllowed } from './workspace-authority';
import { cancelTree, recordTaskEvent, taskIdentity, taskTitle, wallTime, type TaskTransaction } from './task-storage';
import { snapshotToolConnection, toolWorkSnapshot } from './tool-work';

const pageSize = 32;
const summary = {
  ...taskIdentity,
  title: tasks.title,
  agentName: tasks.agentName,
  provider: tasks.provider,
  createdAt: tasks.createdAt,
  scheduledFor: tasks.scheduledFor,
  scheduleZone: tasks.scheduleZone,
  attemptCount: tasks.attemptCount,
};

const iso = (date: Date | null) => date?.toISOString() ?? null;
const toSummary = (row: Omit<TaskSummary, 'createdAt' | 'scheduledFor'> & { createdAt: Date; scheduledFor: Date | null }): TaskSummary => ({
  ...row, createdAt: row.createdAt.toISOString(), scheduledFor: iso(row.scheduledFor),
});

type TaskRequest = { eventData?:Record<string,unknown>;combine?:true; learn?:boolean; navigation?:'temporary'|'remember'; connectorPin?:{id:string;revision:number;dynamic?:boolean;extras?:{id:string;revision:number}[]}; requestId: string; initiatorId?:string; agentId: string; objective: string; locale: Locale; project?: ProjectScope; conversationId?: string; schedule?: { runAt: string; timeZone: string }; coding?: CodingReference; researchUrls?: string[]; searchWeb?: boolean; documentFormat?: DocumentFormat; attachmentIds?: string[] };
type TaskCreation = { id: string; state: TaskState } | { error: 'idempotencyConflict' | 'providerUnavailable' | 'notFound' | 'invalid' | 'forbidden' };

async function existingRequest(tx: TaskTransaction, ownerId: string, values: TaskRequest): Promise<TaskCreation | undefined> {
  const [existing] = await tx.select({
    ...taskIdentity, learn:tasks.learn,navigation:tasks.navigation, connectorPin:tasks.connectorPin, initiatorId:tasks.initiatorId, scheduledFor: tasks.scheduledFor, scheduleZone: tasks.scheduleZone, agentId: tasks.agentId, objective: tasks.objective, researchUrls: tasks.researchUrls, searchWeb: tasks.searchWeb, documentFormat: tasks.documentFormat, attachmentIds: tasks.attachmentIds, projectId: tasks.projectId, includeKnowledge: tasks.includeKnowledge, conversationId: tasks.conversationId, parentId: tasks.parentId, toolId: toolWork.taskId, codingId: tasks.codingRepositoryId, codingConsentId: tasks.codingConsentId, codingConsentAgentId: tasks.codingConsentAgentId, includeRepositoryKnowledge: tasks.includeRepositoryKnowledge, revision: codingRepositories.revision,
  }).from(tasks).leftJoin(codingRepositories, and(eq(codingRepositories.ownerId, tasks.ownerId), eq(codingRepositories.id, tasks.codingConsentId))).leftJoin(toolWork, eq(toolWork.taskId, tasks.id)).where(and(eq(tasks.ownerId, ownerId), eq(tasks.requestId, values.requestId)));
  if (!existing) return undefined;
  const scope = scopeColumns(values.project);
  if (JSON.stringify(existing.connectorPin?.extras?.map(p=>[p.id,p.revision]))!==JSON.stringify(values.connectorPin?.extras?.map(p=>[p.id,p.revision]))||!!existing.connectorPin?.dynamic!==!!values.connectorPin?.dynamic||existing.learn!==!!values.learn||existing.navigation!==(values.navigation??null)||existing.connectorPin?.id!==values.connectorPin?.id||existing.connectorPin?.revision!==values.connectorPin?.revision||existing.initiatorId !== (values.initiatorId??null) || existing.toolId || existing.codingId || existing.parentId || existing.conversationId !== (values.conversationId ?? null) || existing.agentId !== values.agentId || existing.objective !== values.objective ||
    existing.projectId !== scope.projectId || existing.includeKnowledge !== scope.includeKnowledge || existing.codingConsentId !== (values.coding?.repositoryId ?? null) ||
    existing.codingConsentAgentId !== (values.coding?.agentId ?? null) || existing.includeRepositoryKnowledge !== (values.coding?.includeRepositoryKnowledge ?? false) || existing.revision !== (values.coding?.revision ?? null) ||
    existing.searchWeb !== !!values.searchWeb || existing.documentFormat !== (values.documentFormat ?? null) || JSON.stringify(existing.attachmentIds) !== JSON.stringify(values.attachmentIds ?? []) || JSON.stringify(existing.researchUrls) !== JSON.stringify(values.researchUrls ?? []) || iso(existing.scheduledFor) !== (values.schedule?.runAt ?? null) || existing.scheduleZone !== (values.schedule?.timeZone ?? null)) return { error: 'idempotencyConflict' };
  return { id: existing.id, state: existing.state };
}

export async function enqueueTask(tx: TaskTransaction, ownerId: string, values: TaskRequest, permits: ModelPermission, budget?: { atlas?:true; toolLimit: number; maxChildren: number;preview?:Extract<import('@overdot/core').FlowAction,{action:'dryRun'}>['draft']; isolated?:boolean; omitSkills?:true; trial?:import('@overdot/core').SkillRevision }): Promise<TaskCreation> {
        if(!await workspaceActorAllowed(tx,ownerId,values.initiatorId)) return {error:'forbidden'};
        const research = values.researchUrls === undefined ? undefined : researchUrlsSchema.safeParse(values.researchUrls);
        if(values.eventData&&!budget)return {error:'invalid'};
        if(values.navigation&&(!research?.success || research.data.length!==1 || values.documentFormat || budget))return {error:'invalid'};
        if(values.learn&&(!values.project||values.conversationId||research||values.searchWeb||values.coding||values.schedule||budget))return {error:'invalid'};
        const publicResearch = !!(research || values.searchWeb);
        if ((research && (!research.success || values.searchWeb)) || (publicResearch && (values.schedule || values.coding || values.conversationId || values.project?.includeKnowledge || (budget && (budget.maxChildren !== 0 || !research))))) return { error: 'invalid' };
        const attachments = attachmentIds.safeParse(values.attachmentIds ?? []);
        const combined=!!(values.combine&&research?.success&&values.project&&!values.navigation&&!budget&&!values.connectorPin?.dynamic&&(values.attachmentIds?.length||values.connectorPin));
        if((values.combine&&!combined)||!attachments.success || (values.documentFormat && ((budget && !budget.atlas) || values.schedule || values.coding)) || (attachments.data.length && ((publicResearch&&!combined) || budget || values.schedule || values.coding || (!values.project && !values.conversationId)))) return { error: 'invalid' };
        const isolatedFiles = !!(values.connectorPin || values.documentFormat || attachments.data.length);
        if (research?.success) values = { ...values, researchUrls: research.data };
        const existing = await existingRequest(tx, ownerId, values);
        if (existing) return existing;
        const [agent] = await tx.select({
          name: agents.name, provider: agents.provider, ...admittedAgentInstructions, model: agents.model, reasoningEffort: agents.reasoningEffort,
          maxChildren: agents.maxChildren, toolLimit: agents.toolLimit, knowledgeAccess: agents.knowledgeAccess,
        }).from(agents)
          .where(and(eq(agents.ownerId, ownerId), eq(agents.id, values.agentId)));
        if (!agent || (values.project && !await projectExists(tx, ownerId, values.project.projectId))) return { error: 'notFound' } as const;
        if (budget?.atlas && (agent.provider!=='deterministic' || agent.knowledgeAccess || agent.maxChildren || !values.eventData?.atlasComparison || !budget.isolated)) return {error:'forbidden'};
        if(budget?.preview){
            const d=budget.preview;
            Object.assign(agent,{name:d.name,instructions:d.instructions,provider:d.provider,model:d.model??null,reasoningEffort:d.reasoningEffort??null,skills:[],maxChildren:0});
        }
        if(values.connectorPin){
          if(agent.provider==='deterministic'||(!combined&&(budget||publicResearch||values.documentFormat||values.project||values.conversationId||values.coding||values.schedule||attachments.data.length)))return {error:'invalid'} as const;
          const pins=[values.connectorPin,...(values.connectorPin.extras??[])];
          if(pins.length>1&&(!combined||agent.provider!=='openai'||pins.length>4||pins.length>agent.toolLimit||new Set(pins.map(p=>p.id)).size!==pins.length))return {error:'invalid'} as const;
          for(const {id,revision} of pins)
          if(!(await tx.execute(sql`select id from studio_connector where id=${id} and owner_id=${ownerId} and revision=${revision} and agent_id=${values.agentId} and enabled and state='ready' for share`)).rowCount)return {error:'forbidden'} as const;
        }
        const { project, schedule, coding, combine, ...request } = values;
        if (schedule) {
          if (!scheduleSchema.safeParse(schedule).success) return { error: 'invalid' } as const;
          const { rows } = await tx.execute<{ allowed: boolean }>(sql`select ${schedule.runAt}::timestamptz between ${wallTime} + interval '1 second' and ${wallTime} + ${scheduleDays} * interval '1 day' as allowed`);
          if (!rows[0]?.allowed) return { error: 'invalid' } as const;
        }
        if (request.conversationId) {
          const [thread] = await tx.select({ projectId: conversations.projectId }).from(conversations)
            .where(and(eq(conversations.ownerId, ownerId), eq(conversations.id, request.conversationId), eq(conversations.agentId, request.agentId)));
          if (!thread || thread.projectId !== (project?.projectId ?? null)) return { error: 'notFound' } as const;
        }
        if (attachments.data.length && !mayUseAttachments(agent,await attachedContext(tx, ownerId, { conversationId: request.conversationId, projectId: project?.projectId }, attachments.data),attachments.data.length)) return { error: 'invalid' };
        if (!permits(agent)) return { error: 'providerUnavailable' } as const;
        const collaborators = !values.eventData && agent.maxChildren && !publicResearch && !isolatedFiles ? await collaboratorIds(tx, ownerId, values.agentId) : [];
        const maxChildren = collaborators.length ? Math.min(agent.maxChildren, budget?.maxChildren ?? executionLimits.children) : 0;
        if (coding) {
          if (budget || schedule || request.conversationId || !maxChildren || !collaborators.includes(coding.agentId)) return { error: 'invalid' };
          const profile = await activeCodingProfile(tx, ownerId, coding.agentId, coding.repositoryId);
          const [worker] = await tx.select().from(agents).where(and(eq(agents.ownerId, ownerId), eq(agents.id, coding.agentId))).for('share');
          if (!profile || profile.revision !== coding.revision || !worker?.acceptDelegation) return { error: 'notFound' };
          if (!codingProvider(worker.provider) || !permits(worker) || (agent.provider === 'deterministic' && worker.provider !== 'deterministic')) return { error: 'providerUnavailable' };
          if ((worker.provider === 'deterministic' || profile.budget.requireVerification) && !profile.plan) return { error: 'invalid' };
        }
        if (project?.includeKnowledge && (!agent.knowledgeAccess || (agent.provider === 'deterministic' && !maxChildren))) return { error: 'invalid' } as const;
        const managed = !budget?.isolated&&!budget?.preview&&!values.eventData && !budget?.trial && !publicResearch && !isolatedFiles && (agent.provider !== 'deterministic' || maxChildren > 0);
        const catalogConnection = managed ? await snapshotToolConnection(tx, ownerId, values.agentId, 'read_catalog') : null;
        const reviewConnection = managed ? await snapshotToolConnection(tx, ownerId, values.agentId, 'stage_review') : null;
        const route=!budget&&!schedule&&!coding&&!publicResearch&&!isolatedFiles&&!request.conversationId&&
          !project?.includeKnowledge&&!catalogConnection&&!reviewConnection&&!maxChildren ?
          await routeText(tx,ownerId,values.agentId,project?.projectId??null,values.locale,agent,permits):undefined;
        const [task] = await tx.insert(tasks).values({
          ...request,rehearsal:!!(budget?.preview||budget?.isolated), combined:!!combine, ...scopeColumns(project), ownerId, agentName: agent.name, provider: agent.provider, instructions: agent.instructions, skills: budget?.omitSkills ? [] : budget?.trial ? [budget.trial] : agent.skills,
          model: route?.model??agent.model, reasoningEffort: agent.reasoningEffort, catalogConnection, reviewConnection, title: taskTitle(values.objective),
          ...(coding && { codingConsentId: coding.repositoryId, codingConsentAgentId: coding.agentId, includeRepositoryKnowledge: coding.includeRepositoryKnowledge }),
          collaborators, maxChildren, toolLimit: Math.min(agent.toolLimit, budget?.toolLimit ?? executionLimits.toolCalls), deadlineAt: maxChildren && !schedule ? sql`${wallTime} + ${executionLimits.treeMinutes} * interval '1 minute'` : null,
          ...(schedule && { state: 'scheduled' as const, scheduledFor: new Date(schedule.runAt), scheduleZone: schedule.timeZone, availableAt: new Date(schedule.runAt) }),
        }).onConflictDoNothing({ target: [tasks.ownerId, tasks.requestId] }).returning(taskIdentity);
        if (!task) {
          const duplicate = await existingRequest(tx, ownerId, values);
          if (!duplicate) throw new Error('Task request conflict has no visible row.');
          return duplicate;
        }
        if(route)await tx.execute(sql`update task set model_route=${JSON.stringify(route)}::jsonb where id=${task.id} and owner_id=${ownerId}`);
        await recordTaskEvent(tx, task.id, { kind: schedule ? 'scheduled' : 'queued' });
        return task;
}

type RunFilters = { q?: string; state?: string; project?: string; agent?: string };

function selectRuns(ownerId: string, { q, agent, project }: RunFilters) {
  return and(
    eq(tasks.ownerId, ownerId),
    q ? sql`strpos(lower(concat_ws(' ',${tasks.title},${tasks.objective},${tasks.agentName})),lower(${q}))>0` : undefined,
    agent ? eq(tasks.agentId, agent) : undefined,
    project ? eq(tasks.projectId, project) : undefined,
  );
}

export function taskRepository(db: Database, ownerId: string) {
  return {
    create: (values: TaskRequest, permits: ModelPermission) => db.transaction((tx) => enqueueTask(tx, ownerId, values, permits)),
    projectOptions() {
      return db.select({ id: projects.id, name: projects.name }).from(projects)
        .where(eq(projects.ownerId, ownerId)).orderBy(asc(projects.name), asc(projects.id));
    },
    async office(filters: RunFilters, personal: boolean) {
      type SeatTask = {
        id:string; agent:string; project:string|null; name:string|null; title:string; state:TaskState;
        parent:string|null; pending:boolean; flow:string|null; blocked:boolean; held:boolean; expires:string|null;
        changed:string; at:string; event:number|null; kind:TaskSnapshot['events'][number]['kind']|null;
        source:string|null; sourceName:string|null; reviewer:boolean|null; step:number|null; expired:boolean;
        failures:number; completed:number; active:number;
      };
      const rows = await db.execute<SeatTask>(sql`
        with scoped as (
          select task.id,agent_id agent,project_id project,agent_name name,title,state,parent_id parent,
            created_at,finished_at,lease_until,owner_id,
            count(*) filter(where state='failed') over(partition by agent_id)::int failures,
            count(*) filter(where state='completed') over(partition by agent_id)::int completed,
            count(*) filter(where state in ('running','cancel_requested')) over(partition by agent_id)::int active,
            row_number() over(partition by agent_id order by created_at desc,task.id desc) as n
          from task where ${selectRuns(ownerId,filters)}
        ), visible as (
          select s.*,w.id flow,w.held,w.blocked,w.status from scoped s
          left join work_chain w on ${personal} and w.current_task=s.id and w.owner_id=s.owner_id
            and (w.held or w.status='waiting')
          where s.n=1 or w.id is not null or s.state not in ('failed','completed','cancelled')
        )
        select s.id,s.agent,s.project,s.name,s.title,s.state,s.parent,s.failures,s.completed,s.active,s.flow,
          coalesce(s.held,false) held,coalesce(s.blocked,false) blocked,
          coalesce(s.status='waiting' and not s.held and not s.blocked,false)
            or (s.state='awaiting_approval' and coalesce(a.expires_at>now(),true)) pending,
          s.created_at::text at, greatest(e.created_at,h.recorded_at,s.created_at)::text changed,
          a.expires_at::text expires, coalesce(a.expires_at<=now() or s.lease_until<=now(),false) expired,
          e.kind,e.id event,coalesce(h.source_task,s.parent) as source,origin.agent_name as "sourceName",
          h.reviewer,h.step
        from visible s
        left join tool_work a on a.task_id=s.id and a.owner_id=s.owner_id and a.state='pending'
        left join lateral (select id,kind,created_at from task_event where task_id=s.id order by id desc limit 1) e on true
        left join lateral (select source_task,step,reviewer,recorded_at from workflow_history
          where owner_id=s.owner_id and next_task=s.id order by revision desc limit 1) h on true
        left join task origin on origin.owner_id=s.owner_id and origin.id=coalesce(h.source_task,s.parent)
        order by pending desc,expires asc nulls last,(s.state='running') desc,s.created_at desc,s.id`);
      return { rows: rows.rows.map(r=>({...r, at:new Date(r.at).toISOString(),
        changed:new Date(r.changed).toISOString(), expires:r.expires && new Date(r.expires).toISOString()})), at: new Date().toISOString() };
    },
    async board(filters: RunFilters) {
      const lane = sql<BoardLane>`case ${sql.join(boardLanes.map(key =>
        sql`when ${inArray(tasks.state, statesInLane(key))} then ${key}::text`), sql` `)} end`;
      const totals = db.select({
        lane: lane.as('lane'),
        total: sql<number>`count(*)`.mapWith(Number).as('total'),
      }).from(tasks).where(selectRuns(ownerId, filters)).groupBy(sql`1`).as('totals');
      const recent = db.select({ id: tasks.id }).from(tasks)
        .where(and(selectRuns(ownerId, filters), sql`${lane} = ${totals.lane}`))
        .orderBy(sql`${tasks.createdAt} desc nulls last, ${tasks.id} desc nulls last`).limit(6).as('recent');
      const cards = await db.select({
        run: {
          ...summary, agentId: tasks.agentId, projectId: tasks.projectId, availableAt: tasks.availableAt,
          lane: totals.lane, total: totals.total,
        },
        children: sql<number>`(select count(*) from task child where child.parent_id = recent.id and child.owner_id = ${ownerId})`.mapWith(Number),
        done: sql<number>`(select count(*) from task child where child.parent_id = recent.id and child.owner_id = ${ownerId} and child.state = 'completed')`.mapWith(Number),
      }).from(totals).innerJoinLateral(recent, sql`true`)
        .innerJoin(tasks, and(eq(tasks.id, recent.id), eq(tasks.ownerId, ownerId)))
        .orderBy(desc(tasks.createdAt), desc(tasks.id));
      return cards.map(({run, children, done}) => ({
        ...toSummary(run), agentId: run.agentId, projectId: run.projectId, lane: run.lane,
        total: run.total, children, done, availableAt: run.availableAt.toISOString(),
      }));
    },
    async list(before?: string, filters: RunFilters = {}) {
      const earlier = before ? sql`(${tasks.createdAt}, ${tasks.id}) < (
        select created_at, id from task where owner_id = ${ownerId} and id = ${before}
      )` : undefined;
      const {state}=filters;
      const lane = boardLanes.find(key => key === state);
      const rows = await db.select({...summary,agentId:tasks.agentId,projectId:tasks.projectId,
        failure:sql<TaskFailure|null>`(select ta.failure from task_attempt ta where ta.task_id=task.id and ta.number=task.attempt_count)`,
      }).from(tasks).where(and(selectRuns(ownerId, filters), earlier,
        lane ? inArray(tasks.state, statesInLane(lane)) : state ? sql`${tasks.state}::text=${state}` : undefined))
        .orderBy(desc(tasks.createdAt), desc(tasks.id)).limit(pageSize + 1);
      return { tasks: rows.slice(0, pageSize).map(row=>({...toSummary(row),agentId:row.agentId,projectId:row.projectId,failure:row.failure})), olderThan: rows.length > pageSize ? rows[pageSize - 1]?.id : undefined };
    },
    recentActive(){
      return db.select({id:tasks.id,title:tasks.title,state:tasks.state}).from(tasks).where(and(eq(tasks.ownerId,ownerId),sql`${tasks.state} in ('queued','running','retry_wait','waiting_dependencies','awaiting_approval','scheduled')`))
        .orderBy(desc(tasks.createdAt),desc(tasks.id)).limit(4);
    },
    async fromConversation(conversationId: string) {
      return (await db.select(summary).from(tasks).where(and(eq(tasks.ownerId, ownerId), eq(tasks.conversationId, conversationId)))
        .orderBy(desc(tasks.createdAt), desc(tasks.id)).limit(8)).map(toSummary);
    },
    async find(taskId: string): Promise<TaskSnapshot | undefined> {
      return db.transaction(async (tx) => {
        const [row] = await tx.select({
          ...summary, learn:tasks.learn,navigation:tasks.navigation,objective: tasks.objective, availableAt: tasks.availableAt, finishedAt: tasks.finishedAt,
          projectId: tasks.projectId, includeKnowledge: tasks.includeKnowledge, researchUrls: tasks.researchUrls, researchLedger: tasks.researchLedger, model: tasks.model, reasoningEffort: tasks.reasoningEffort,
          codingId: tasks.codingRepositoryId, codingBudget: tasks.codingBudget, codingConsentId: tasks.codingConsentId, codingConsentAgentId: tasks.codingConsentAgentId,
          includeRepositoryKnowledge: tasks.includeRepositoryKnowledge, parentId: tasks.parentId, conversationId: tasks.conversationId, deadlineAt: tasks.deadlineAt, toolUses: tasks.toolUses, toolLimit: tasks.toolLimit,
        }).from(tasks).where(and(eq(tasks.ownerId, ownerId), eq(tasks.id, taskId)));
        if (!row) return undefined;
        const attempts = await tx.select({
          documentPages:taskAttempts.documentPages, recall:receiptView(taskAttempts.recall,'task'),number: taskAttempts.number, state: taskAttempts.state, reply: taskAttempts.reply, wordCount: taskAttempts.wordCount, failure: taskAttempts.failure,
          startedAt: taskAttempts.startedAt, finishedAt: taskAttempts.finishedAt, dispatchedAt: taskAttempts.dispatchedAt, checkpointAt: taskAttempts.checkpointAt, catalogResult: taskAttempts.catalogResult,
          modelRequests: taskAttempts.modelRequests, usage: taskAttempts.usage, codingActivity: taskAttempts.codingActivity, codingResult: taskAttempts.codingResult, codingEvidence: taskAttempts.codingEvidence,
        }).from(taskAttempts).where(eq(taskAttempts.taskId, taskId)).orderBy(asc(taskAttempts.number));
        const events = await tx.select({
          id: taskEvents.id, kind: taskEvents.kind, attemptNumber: taskEvents.attemptNumber, failure: taskEvents.failure, createdAt: taskEvents.createdAt,
        }).from(taskEvents).where(eq(taskEvents.taskId, taskId)).orderBy(asc(taskEvents.id));
        const [action] = await tx.select().from(toolWork).where(and(eq(toolWork.taskId, taskId), eq(toolWork.ownerId, ownerId)));
        const children = await tx.select({ ...summary, finishedAt: tasks.finishedAt, codingId: tasks.codingRepositoryId, candidate: taskAttempts.codingResult, evidence: taskAttempts.codingEvidence })
          .from(tasks).leftJoin(taskAttempts, and(eq(taskAttempts.taskId, tasks.id), eq(taskAttempts.number, tasks.attemptCount)))
          .where(childrenOf({ id: taskId, ownerId })).orderBy(asc(tasks.createdAt), asc(tasks.id)).limit(executionLimits.children);
        const { objective, availableAt, finishedAt, projectId, includeKnowledge, researchUrls, researchLedger, model, reasoningEffort, parentId, conversationId, codingId, codingBudget, codingConsentId, codingConsentAgentId, includeRepositoryKnowledge, deadlineAt, toolUses, toolLimit, ...basic } = row;
        const [codingRepository] = codingId ? await tx.select({ id: codingRepositories.id, name: codingRepositories.name, revision: codingRepositories.revision, branch: codingRepositories.branch, enabled: codingRepositories.enabled,
          kind: sql<'local' | 'github'>`case when ${codingRepositories.githubConnectionId} is null then 'local' else 'github' end`,
        }).from(codingRepositories).where(and(eq(codingRepositories.ownerId, ownerId), eq(codingRepositories.id, codingId))) : [];
        const [consent] = codingConsentId ? await tx.select({ revision: codingRepositories.revision }).from(codingRepositories)
          .where(and(eq(codingRepositories.ownerId, ownerId), eq(codingRepositories.id, codingConsentId))) : [];
        const meter = codingId ? await tx.select({ attempt: codingRequests.attempt, sequence: codingRequests.sequence, reserved: codingRequests.reserved,
          state: codingRequests.state, usage: codingRequests.usage, startedAt: codingRequests.startedAt, finishedAt: codingRequests.finishedAt,
        }).from(codingRequests).where(eq(codingRequests.taskId, taskId)).orderBy(asc(codingRequests.attempt), asc(codingRequests.sequence)) : [];
        type History = NonNullable<TaskSnapshot['workflow']>[number];
        const history = await tx.execute<History & {at:string}>(sql`
          select revision, step, recorded_at as at, kind, result, reviewer,
            coalesce(source_task,case when next_task=${taskId} then task_id end) as source, next_task as next
          from workflow_history where owner_id=${ownerId} and (task_id=${taskId} or next_task=${taskId})
          order by revision desc limit 64`);
        const search = observedSearch(await searchForTask(tx, ownerId, taskId), row.state);
        return {
          search, workflow: history.rows.reverse().map(({at,...event}) => ({...event,createdAt:new Date(at).toISOString()})),
          research: search?.sources ?? researchSnapshots(researchUrls, researchLedger),
          codingMode: codingId ? codingBudget ? 'gateway' : 'fixture' : null,
          codingConsent: codingConsentId && codingConsentAgentId && consent ? { agentId: codingConsentAgentId, repositoryId: codingConsentId, revision: consent.revision, includeRepositoryKnowledge } : null,
          codingRequests: meter.map((request) => ({ ...request, startedAt: request.startedAt.toISOString(), finishedAt: iso(request.finishedAt) })),
          ...toSummary(basic),learn:row.learn,navigation:row.navigation, objective, model, reasoningEffort, codingRepository: codingRepository ?? null, availableAt: availableAt.toISOString(), finishedAt: iso(finishedAt),
          parentId, conversationId, deadlineAt: iso(deadlineAt), toolUses, toolLimit, children: children.map(({ finishedAt, codingId: childCodingId, candidate, evidence, ...child }) => ({
            ...toSummary(child), finishedAt: iso(finishedAt), coding: childCodingId ? codingOutcome(child.state, candidate, evidence) : null,
          })),
          project: readProjectScope({ projectId, includeKnowledge }), toolWork: action ? toolWorkSnapshot(action) : null,
          attempts: attempts.map((attempt) => ({
            ...attempt, startedAt: attempt.startedAt.toISOString(), finishedAt: iso(attempt.finishedAt),
            dispatchedAt: iso(attempt.dispatchedAt), checkpointAt: iso(attempt.checkpointAt),
          })),
          events: events.map((event) => ({ ...event, createdAt: event.createdAt.toISOString() })),
        };
      }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
    },
    async cancel(taskId: string) {
      return db.transaction(async (tx) => {
        const [task] = await tx.select().from(tasks).where(and(eq(tasks.ownerId, ownerId), eq(tasks.id, taskId))).for('update');
        return task ? { id: task.id, state: await cancelTree(tx, task) } : undefined;
      });
    },
  };
}
