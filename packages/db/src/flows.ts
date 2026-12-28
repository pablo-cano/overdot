import {lockWorkspaceManager} from './workspace-authority';
import {taskLimits} from './governance';
import {tasks} from './schema';
import {saveTemplate,templateChain,matchesSkill} from './blueprints';
import {validReviewAmounts} from '@overdot/core';
import {fieldReviews} from './field-review';
import { skillRepository } from './skills';
import { matchesStep, acceptsResult,validCriterion,suitableLesson } from '@overdot/core';
import { freshSources } from './knowledge';
import { randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import {
  type FlowAction,
  type ModelPermission,
  type Locale,
  type ApiError,
  permitsModel,
  type CatalogModel,
} from '@overdot/core';
import type { Database } from './database';
import { freezeRecipe, startAtlas, removeAtlas, atlasHandoff } from './atlas';
import { agents } from './schema';
import { enqueueTask } from './tasks';
import { effectiveAccountModels } from './model-control';
import type { TaskTransaction } from './task-storage';

type Plan = Extract<FlowAction, { action: 'chain' }>['steps'];
const isolated = { toolLimit: 1, maxChildren: 0, isolated: true };
class Denied extends Error {
  constructor(readonly reason: ApiError) {
    super(reason);
  }
}
type Thread={conversationId:string|null;projectId:string|null};
function chatLink(source:Thread){
  if(!source.conversationId&&source.projectId)return {project:{projectId:source.projectId,includeKnowledge:false}};
  if(source.conversationId)return {conversationId:source.conversationId,
    project:source.projectId?{projectId:source.projectId,includeKnowledge:false}:undefined};
}
type Chain = Thread & {
  device:{bytes:number;words:number;lines:number}|null; devicePending:boolean;
  escalated:boolean; coordinator:string|null; captain:string|null; quorum:number; reviewers:string[];
  blueprint:string|null; blueprintRevision:number|null;
  replayOf:string|null; replayStep:number|null; previousPrompt:string|null; atlas:boolean;
  id: string;
  owner: string;
  agent: string;
  plan: Plan;
  position: number;
  task: string;
  reply: string;
  state: string;
  locale: Locale;
  held: boolean;
  names: (string | null)[];
  requestCap: number;
  requests: number;
  blocked: boolean;
  recoveries: number;
  objective: string;
  receipts: { task: string; step: number; objective?:string; result: 'checked' | 'recorded' | 'mismatch' | 'loop' | 'failed' }[];
  revision: number;
  direction: string;
  status: 'waiting' | 'running' | 'done' | 'failed' | 'stopped';
};
const validVote = sql`not exists(select from task_policy p where p.owner_id=w.owner_id and p.scope='workspace'
  and v.created_at + (p.limits->>'voteMinutes')::int * interval '1 minute' <= statement_timestamp())`;
export const currentVote = sql`${validVote} and exists(select from workspace ws join organization org on org.id=ws.organization_id where ws.owner_id=w.owner_id and (org.owner_id=v.reviewer or exists(select from organization_member m where m.organization_id=org.id and m.account_id=v.reviewer and m.role='admin')))`;
const candidate = sql`select w.id,(select result from device_review d where d.chain_id=w.id and d.owner_id=w.owner_id and d.task_id=w.current_task) device,
 exists(select from device_review d where d.chain_id=w.id and d.owner_id=w.owner_id and d.task_id=w.current_task and d.finished is null) "devicePending",w.escalated_by is not null escalated,w.coordinator,w.quorum,(select name from "user" where id=w.coordinator) captain,
 array(select u.name from workflow_vote v join "user" u on u.id=v.reviewer where v.chain_id=w.id and v.revision=w.revision and v.approved and ${currentVote}) reviewers,w.owner_id as owner,w.agent_id as agent,w.plan,w.blueprint_id blueprint,w.blueprint_revision "blueprintRevision",w.replay_of "replayOf",w.replay_step "replayStep",w.previous_prompt "previousPrompt",
 exists(select from atlas_run r where r.id=w.id) atlas,
 array(select g.name from jsonb_array_elements(w.plan) with ordinality as p(step,n)
   left join agent g on g.owner_id=w.owner_id and g.id=coalesce((p.step->>'executor')::uuid,w.agent_id) order by p.n) as names,
 t.conversation_id as "conversationId",t.project_id as "projectId",w.position,w.status,w.receipts,w.blocked,w.request_cap as "requestCap",w.requests,w.recoveries,t.objective,w.held,w.revision,w.direction,t.id as task,t.state,t.locale,a.reply
 from work_chain w join task t on t.owner_id=w.owner_id and t.id=w.current_task left join task_attempt a on a.task_id=t.id and a.number=t.attempt_count`;
async function verifyResult(tx: TaskTransaction, run: Chain): Promise<Chain['receipts'][number]['result']> {
  if (run.state !== 'completed' || !run.reply?.trim()) return 'failed';
  const expected = run.plan[run.position]?.expect;
  if(expected==='@review' && !(await tx.execute(sql`select from task where id=${run.task} and owner_id=${run.owner}
    and event_data->'verification'->>'complete'='true'`)).rowCount)return 'failed';
  if (expected && !acceptsResult(run.reply,expected,run.plan[run.position]?.independent)) return 'mismatch';
  const repeat = await tx.execute(sql`
    select 1 from work_chain w cross join lateral jsonb_array_elements_text(w.history) h
    join task t on t.id=h.value::uuid
    join task_attempt a on a.task_id=t.id and a.number=t.attempt_count
    where w.id=${run.id} and t.owner_id=${run.owner} and t.id<>${run.task}
    and t.agent_id=(select agent_id from task where id=${run.task} and owner_id=${run.owner})
    and lower(trim(t.objective))=lower(trim(${run.objective})) and a.reply=${run.reply} limit 1`);
  if (repeat.rowCount) return 'loop';
  return expected ? 'checked' : 'recorded';
}

async function evidence(tx: TaskTransaction, run: Chain, index: number, task: string) {
  const planned = run.plan[index - 1]!;
  const [record] = (await tx.execute<{
    task: string; objective: string; attempt: number; reply: string; execution: Record<string, unknown> | null;
    revision:number|null; reviewId:string|null; document: string | null; page: number | null; fields: unknown; complete: boolean;
  }>(sql`select t.id task,t.objective,a.number attempt,a.reply,t.event_data->'execution' execution,
    (select min(h.revision) from workflow_history h where h.owner_id=t.owner_id and h.chain_id=${run.id}
      and (h.next_task=t.id or h.task_id=t.id)) revision,
    t.event_data->>'reviewId' "reviewId",t.event_data->>'document' document,t.event_data->'page' page,t.event_data->'fields' fields,
    a.checkpoint_at is not null and length(a.reply)<=4000 and
      coalesce(t.event_data->>'truncated','false')='false' complete
    from task t join task_attempt a on a.task_id=t.id and a.number=t.attempt_count
    where t.owner_id=${run.owner} and t.id=${task} and t.state='completed' and a.state='completed'
      and t.agent_id=${planned.executor??run.agent}`)).rows;
  if (!record?.reply?.trim() || !record.complete || !await freshSources(tx,run.owner,task)) return;
  if(record.reviewId){
    const [review]=await fieldReviews(tx,run.owner,{id:record.reviewId});
    if(!review||!validReviewAmounts(review.fields)||review.digest!==record.document||review.page!==record.page)return;
  }
  const {reply,execution,...source} = record;
  return {reply, verification:{
    ...source, step:index, planned:planned.prompt, criterion:planned.expect??null,
    chain:run.id, blueprintRevision:run.blueprintRevision,
    branch:record.objective===planned.prompt?'primary':record.objective===planned.otherwise?'otherwise':'modified',
    ...execution,
  }};
}

async function handoff(tx: TaskTransaction, run: Chain, step: Plan[number], hit: boolean) {
  const agentId = step.executor ?? run.agent;
  if(run.blueprint){
    const [template]=(await tx.execute<{definition:import('@overdot/core').Blueprint}>(sql`select definition from workflow_blueprint where owner_id=${run.owner} and id=${run.blueprint} and revision=${run.blueprintRevision}`)).rows;
    const required=template?.definition.steps[run.position+1];
    if(!required||!await matchesSkill(tx,run.owner,agentId,required.skill))return;
  }
  if (step.independent && run.plan.slice(0,run.position+1).some(s => (s.executor ?? run.agent) === agentId)) return;
  const index = step.source ?? run.position+1;
  const previous = index === run.position+1;
  const task = previous ? run.task : (await tx.execute<{id:string}>(sql`
    select history->>${index-1}::int id from work_chain where id=${run.id} and owner_id=${run.owner}`)).rows[0]?.id;
  if (!task) return;
  const review = step.independent && step.expect==='@review';
  const proof = review ? await evidence(tx,run,index,task) : undefined;
  if (review && !proof) return;
  const reply = proof?.reply ?? (previous ? run.reply : (await tx.execute<{reply:string}>(sql`
    select a.reply from task t join task_attempt a on a.task_id=t.id and a.number=t.attempt_count
    where t.id=${task} and t.owner_id=${run.owner} and t.state='completed'`)).rows[0]?.reply);
  if (!reply) return;
  const chars=Array.from(reply);
  const clipped=chars.length>4000||!!(await tx.execute(sql`select 1 from task where id=${task}
    and owner_id=${run.owner} and event_data->>'truncated'='true'`)).rowCount;
  const text=chars.slice(0,4000).join('');
  return {agentId,eventData:{
    ...(previous?{previousResult:text}:{sourceStep:index,sourceResult:text}),
    ...(clipped?{truncated:true}:{}),
    ...(proof?{verification:proof.verification}:{}),
    execution:{sourceTask:task,revision:run.revision,branch:hit?'primary':'otherwise',supervised:!!run.direction},
  }};
}
async function recordStep(tx: TaskTransaction, owner: string, id: string, task: string, kind: string, result?: string) {
  await tx.execute(sql`insert into workflow_history(chain_id,revision,owner_id,task_id,step,kind,result,next_task,source_task,reviewer)
    select id,revision,owner_id,${task},position+case when current_task=${task} or ${kind}='recovered' then 1 else 0 end,
      ${kind},${result ?? null},nullif(current_task,${task}::uuid),
      case when current_task<>${task} and position>0
        then (history->>(coalesce((plan->position->>'source')::int,position)-1))::uuid end,
      coalesce((plan->position->>'independent')::boolean,false)
    from work_chain where owner_id=${owner} and id=${id}`);
}

async function advance(tx: TaskTransaction, run: Chain, permit: ModelPermission, approval?: boolean) {
  const step = run.plan[run.position + 1];
  const receipt = {task: run.task, objective:run.objective, step: run.position+1, result: await verifyResult(tx, run)};
  const receipts = run.receipts.at(-1)?.task === run.task ? run.receipts : [...run.receipts, receipt];
  let blocked = false;
  let status = 'done',
    task = run.task;
  if (approval === false) status = 'stopped';
  else if (['mismatch','loop','failed'].includes(receipt.result)) status = 'failed';
  else if (step) {
    const hit = matchesStep(step,run.reply);
    const objective = hit===undefined ? undefined : hit ? step.prompt : step.otherwise;
    if (!objective) status = 'stopped';
    else if (step.review && approval !== true) status = 'waiting';
    else {
      const input = !run.coordinator || await lockWorkspaceManager(tx,run.owner,run.coordinator) ? await handoff(tx, run, step, !!hit) : undefined;
      const atlas = await atlasHandoff(tx,run);
      const next = input && atlas!==false && await enqueueTask(
        tx,
        run.owner,
        {
          requestId: randomUUID(),
          objective: run.direction || objective,
          ...chatLink(run),initiatorId:run.coordinator??undefined,
          ...input,...(run.device?{eventData:{...input.eventData,deviceCounts:run.device}}:{}),
          ...atlas,
          locale: run.locale,
        },
        permit,
        atlas ? {...isolated,atlas:true} : isolated,
      );
      if (!next || 'error' in next) {
        status = 'waiting';
        blocked = true;
      }
      else {
        status = 'running';
        task = next.id;
      }
    }
  }
  await tx.execute(sql`update work_chain set escalated_by=null,receipts=${JSON.stringify(receipts)}::jsonb,blocked=${blocked},revision=revision+1,held=false,direction=case when ${status}='waiting' then direction else '' end,status=${status},current_task=${task},position=position+${task === run.task ? 0 : 1},
 history=case when current_task=${task}::uuid then history else history||jsonb_build_array(current_task) end where id=${run.id}`);
  const kind = blocked ? 'blocked' : approval === false ? 'rejected' : status === 'waiting' ? 'review'
    : status === 'running' ? (approval ? 'approved' : 'handoff') : status;
  await recordStep(tx, run.owner, run.id, run.task, kind, receipt.result);
  if(status==='failed' && run.blueprint && !run.coordinator && !run.conversationId && !run.recoveries && run.requests<run.requestCap){
    const alternative=run.plan[run.position]?.alternative;
    if(alternative && alternative!==run.objective)await recoverAlternative(tx,run,alternative,permit);
  }
  if (status==='done') await freezeRecipe(tx,run.owner,run.id);
}
function repaired(data:Record<string,unknown>|null,run:Chain,recovery:string){
  return {...data,execution:{...data?.execution as object,revision:run.revision,recovery,replaces:run.task}};
}
async function recoveryAllowed(tx:TaskTransaction,failed:typeof tasks.$inferSelect,run:Chain){
  const limits=await taskLimits(tx,failed);
  if(run.recoveries>=limits.recoveries||limits.rows.some(rule=>rule.scope==='task'&&Object.keys(rule.limits).length))return false;
  if(failed.deadlineAt&&failed.deadlineAt.getTime()<=Date.now())return false;
  if(run.blueprint){
    const [pinned]=(await tx.execute<{definition:import('@overdot/core').Blueprint}>(sql`select definition from workflow_blueprint where owner_id=${run.owner} and id=${run.blueprint} and revision=${run.blueprintRevision}`)).rows;
    if(!pinned||!await matchesSkill(tx,run.owner,failed.agentId,pinned.definition.steps[run.position]?.skill))return false;
  }
  if(failed.codingRepositoryId || failed.researchUrls.length || failed.connectorPin || failed.searchWeb ||
    failed.catalogConnection || failed.reviewConnection || failed.maxChildren)return false;
  if(!failed.toolUses)return true;
  if(!failed.rehearsal || failed.provider!=='deterministic' || failed.state!=='completed' ||
    failed.toolUses!==1 || failed.attemptCount!==1)return false;
  const count=await tx.execute(sql`select from task_attempt where task_id=${failed.id} and number=1
    and state='completed' and checkpoint_at is not null and word_count is not null and model_requests=0`);
  return count.rowCount===1;
}
async function recoverAlternative(tx:TaskTransaction,run:Chain,objective:string,permit:ModelPermission){
  const [failed]=await tx.select().from(tasks).where(eq(tasks.id,run.task));
  if(!failed || failed.ownerId!==run.owner || failed.state!=='failed'||!failed.rehearsal||failed.toolUses ||
    !await recoveryAllowed(tx,failed,run))return;
  const eligible=await tx.execute(sql`select from task_attempt a where a.task_id=${failed.id}
    and a.number=${failed.attemptCount} and a.failure in ('tool_unavailable','provider_unavailable','interrupted')
    and not exists(select from task_attempt prior where prior.task_id=${failed.id} and prior.dispatched_at is not null)
    and not exists(select from external_action where resource=${run.id})
    and not exists(select from device_review where chain_id=${run.id})`);
  if(!eligible.rowCount||!await freshPrefix(tx,run.owner,run.id))return;
  try{
    await tx.transaction(async nested=>{
      const retry=await enqueueTask(nested,run.owner,{...chatLink(run),agentId:failed.agentId,requestId:randomUUID(),
        locale:run.locale,objective,eventData:repaired(failed.eventData,run,"alternative")},permit,isolated);
      if('error' in retry)throw new Denied(retry.error);
      if(failed.deadlineAt)await nested.update(tasks).set({deadlineAt:failed.deadlineAt}).where(eq(tasks.id,retry.id));
      const same=await nested.execute(sql`select from task a join task b on b.owner_id=a.owner_id
        where a.id=${failed.id} and b.id=${retry.id} and
        (a.provider,a.model,a.reasoning_effort,a.instructions,a.skill_snapshot) is not distinct from
        (b.provider,b.model,b.reasoning_effort,b.instructions,b.skill_snapshot)`);
      if(!same.rowCount)throw new Denied('revisionConflict');
      await nested.execute(sql`update work_chain set status='running',current_task=${retry.id},
        revision=revision+1,recoveries=recoveries+1 where id=${run.id} and owner_id=${run.owner}`);
      await recordStep(nested,run.owner,run.id,run.task,'recovered');
    });
  }catch(error){if(!(error instanceof Denied))throw error}
}
async function freshPrefix(tx:TaskTransaction,owner:string,id:string){
  const [chain]=(await tx.execute<{history:string[]}>(sql`select history from work_chain where owner_id=${owner} and id=${id}`)).rows;
  if(!chain)return false;
  for(const task of chain.history)if(!await freshSources(tx,owner,task))return false;
  return true;
}
export async function advanceFlow(db: Database, available: (owner: string) => readonly CatalogModel[]) {
  return db.transaction(async (tx) => {
    const [run] = (
      await tx.execute<Chain>(
        sql`${candidate} where w.status='running' and (not w.held or t.state<>'completed') and t.state in ('completed','cancelled','failed') order by w.created_at limit 1 for update of w skip locked`,
      )
    ).rows;
    if (!run) return false;
    const models = await effectiveAccountModels(tx, run.owner, available(run.owner));
    await advance(tx, run, (choice) => permitsModel(choice, models));
    return true;
  });
}
export async function startFlow(
  db: Database,
  owner: string,
  command: FlowAction,
  locale: Locale,
  permit: ModelPermission,
  actor=owner,
): Promise<{ id: string } | ApiError> {
  try {
    return await db.transaction(async (tx) => {
      await tx.execute(sql`select 1 from workspace where owner_id=${owner} for no key update`);
      const id = command.id;
      const team=actor!==owner;
      if(!await lockWorkspaceManager(tx,owner,actor))return 'forbidden' as const;
      if(command.action==='archiveBlueprint'){
        const removed=await tx.execute(sql`update workflow_blueprint b set archived=true
          where owner_id=${owner} and id=${id} and not archived
          and (select max(revision) from workflow_blueprint where owner_id=${owner} and id=${id})=${command.revision}`);
        return removed.rowCount?{id}:'revisionConflict' as const;
      }
      if(command.action==='escalate'){
        if(!team)return 'forbidden' as const;
        const changed=await tx.execute(sql`update work_chain set escalated_by=${actor} where owner_id=${owner} and id=${id} and revision=${command.revision} and status in ('waiting','failed') and escalated_by is null`);
        return changed.rowCount?{id}:'revisionConflict' as const;
      }
      if(team && (!['chain','decision','supervise','saveBlueprint','useBlueprint'].includes(command.action)
        ||command.action==='chain'&&(command.conversationId||command.reviewId||command.includeKnowledge)
        ||command.action==='useBlueprint'&&command.reviewId))return 'forbidden' as const;
      if(team&&command.action==='supervise'&&!(await tx.execute(sql`select from work_chain where id=${id} and owner_id=${owner} and coordinator=${actor} for update`)).rowCount)return 'forbidden' as const;
      if(!team && command.action==='saveBlueprint' && command.definition.quorum===2)return 'forbidden' as const;
      if(command.action==='saveBlueprint')return await saveTemplate(tx,owner,command)?{id}:'revisionConflict' as const;
      const action=command.action==='useBlueprint'?await templateChain(tx,owner,command):command;
      if(!action)return 'revisionConflict' as const;
      if(!team && action.action==='chain' && action.quorum===2)return 'forbidden' as const;
      if(action.action==='closeGroup'){
        const result=await tx.execute(sql`update parallel_work g set review=${action.review},reviewed_at=statement_timestamp(),
          incomplete=${!!action.incomplete}
          where g.owner_id=${owner} and g.id=${id} and g.review is null and (
            select count(*)=cardinality(g.tasks) and bool_and(t.state in ('failed','cancelled','completed'))
              and bool_or(t.state<>'completed')=${!!action.incomplete}
            from task t where t.owner_id=g.owner_id and t.id=any(g.tasks))`);
        return result.rowCount?{id}:'revisionConflict' as const;
      }
      if(action.action==='reviewSkill'){
        const allowed=await tx.execute<{threshold:number}>(sql`select threshold from learning_preference where owner_id=${owner} and enabled for share`);
        if(!allowed.rowCount)return 'revisionConflict' as const;
        const live=await tx.execute(sql`select 1 from agent where owner_id=${owner} and id=${action.agent} and profile_revision=${action.revision} for share`);
        if(!live.rowCount)return 'revisionConflict' as const;
        const match=repeatedMisses(await evaluations(tx,owner),allowed.rows[0]!.threshold).find(r=>r.task===id&&r.previous===action.previous&&r.agent===action.agent);
        if(!match)return 'revisionConflict' as const;
        let skillId:string|null=null;
        if(action.skill){
          if(!suitableLesson(action.skill.name+' '+action.skill.instructions))return 'invalid' as const;
          const store=skillRepository(tx,owner);
          const saved=(await store.list()).find(r=>r.instructions===action.skill!.instructions)??await store.create(owner,action.skill);
          if(typeof saved==='string')return saved;
          skillId=saved.skillId;
        }
        await tx.execute(sql`insert into evaluation_skill_decision(owner_id,task_id,prior_task,accepted,skill_id)
          values(${owner},${id},${action.previous},${!!action.skill},${skillId})`);
        return {id};
      }
      if (action.action==='signals') {
        await tx.execute(sql`insert into learning_preference(owner_id,enabled,threshold) values(${owner},${action.enabled},${action.threshold??2})
          on conflict(owner_id) do update set enabled=excluded.enabled,threshold=coalesce(${action.threshold??null}::int,learning_preference.threshold)`);
        return {id};
      }
      if (action.action==='atlas') {
        const created=await startAtlas(tx,owner,action,locale,permit);
        if (!created) throw new Denied('revisionConflict');
        await recordStep(tx,owner,id,created,'assigned');
        return {id};
      }
      if (action.action==='removeAtlas') {
        if (!await removeAtlas(tx,owner,id)) throw new Denied('revisionConflict');
        return {id};
      }
      if ((action.action==='recover'||action.action==='supervise') && (await tx.execute(sql`select 1 from atlas_run where id=${id} and owner_id=${owner}`)).rowCount) return 'revisionConflict' as const;
      if (action.action === 'restoreAgent' || action.action === 'improve') {
        const [agent] = (await tx.execute<{ revision:number }>(sql`
          select profile_revision revision from agent where id=${id} and owner_id=${owner} for update`)).rows;
        if (!agent || agent.revision!==action.current) return 'revisionConflict' as const;
        const where = and(eq(agents.id,id),eq(agents.ownerId,owner));
        if (action.action === 'improve') {
          const failed = await tx.execute(sql`
            select 1 from agent_evaluation e join task t on t.owner_id=e.owner_id and t.id in (e.first_task,e.second_task)
            join task_attempt a on a.task_id=t.id and a.number=t.attempt_count
            where e.owner_id=${owner} and t.id=${action.task} and t.agent_id=${id} and t.state='completed'
            and not (e.skill_control and e.second_task=t.id)
            and (case when t.id=e.first_task then e.first_revision else e.second_revision end)=${agent.revision}
            and strpos(lower(a.reply),lower(e.expected))=0`);
          if (!failed.rowCount) return 'revisionConflict' as const;
          await tx.update(agents).set({ instructions:action.instructions }).where(where);
          await tx.execute(sql`update agent_evaluation set adjustments=array_append(coalesce(adjustments,'{}'::uuid[]),${action.task}::uuid)
            where owner_id=${owner} and ${action.task} in (first_task,second_task)
              and not (${action.task}::uuid=any(coalesce(adjustments,'{}'::uuid[])))`);
        } else {
          const [record] = (await tx.execute<{profile:Profile}>(sql`
            select profile from agent_profile_revision where owner_id=${owner} and agent_id=${id}
            and revision=${action.revision} and revision<${agent.revision}`)).rows;
          if (!record) return 'revisionConflict' as const;
          const {name,description,instructions,appearance,provider,model,reasoningEffort} = record.profile;
          if (!permit({provider,model,reasoningEffort})) return 'providerUnavailable' as const;
          await tx.update(agents).set({name,description,instructions,appearance,provider,model,reasoningEffort}).where(where);
        }
        return {id};
      }
      if (action.action === 'recover') {
        const [run] = (await tx.execute<Chain & { executor: string; input: Record<string, unknown> | null }>(sql`
          select q.*, t.agent_id executor,t.event_data input from (${candidate}
            where w.id=${id} and w.owner_id=${owner} and w.status='failed' and w.current_task=${action.task}
            and w.revision=${action.revision} and w.recoveries<2 and w.requests<w.request_cap for update of w
          ) q join task t on t.id=q.task and t.owner_id=q.owner and t.rehearsal`)).rows;
        if (!run || run.coordinator || run.receipts.at(-1)?.task!==action.task) return 'revisionConflict' as const;
        const [failed]=await tx.select().from(tasks).where(eq(tasks.id,action.task));
        if(!failed||failed.ownerId!==owner||!await recoveryAllowed(tx,failed,run))return 'forbidden' as const;
        if(!await freshPrefix(tx,owner,id))return 'revisionConflict' as const;
        const retry = await enqueueTask(tx, owner, {
          ...chatLink(run),agentId: run.executor, requestId: randomUUID(), locale:run.locale, objective: action.objective,
          eventData: repaired(run.input,run,"manual"),
        }, permit, isolated);
        if ('error' in retry) return retry.error;
        if(failed.deadlineAt)await tx.update(tasks).set({deadlineAt:failed.deadlineAt}).where(eq(tasks.id,retry.id));
        await tx.execute(sql`update work_chain set status='running',current_task=${retry.id},
          revision=revision+1,recoveries=recoveries+1 where id=${id}`);
        await recordStep(tx, owner, id, action.task, 'recovered');
        return {id};
      }
      if (action.action === 'supervise') {
        const [before] = (await tx.execute<{held:boolean}>(sql`select held from work_chain
          where owner_id=${owner} and id=${id} and revision=${action.revision} for update`)).rows;
        if (!before) return 'revisionConflict' as const;
        const updated = await tx.execute(sql`update work_chain set held=${action.held}, direction=${action.direction}, revision=revision+1
          where owner_id=${owner} and id=${id} and current_task=${action.task} and revision=${action.revision}
          and status in ('waiting','running') and position+1<jsonb_array_length(plan)`);
        if (!updated.rowCount) return 'revisionConflict' as const;
        await recordStep(tx, owner, id, action.task, before.held === action.held ? 'edited' : action.held ? 'held' : 'resumed');
        return {id};
      }
      if (action.action === 'decision') {
        const [run] = (
          await tx.execute<Chain>(
            sql`${candidate} where w.owner_id=${owner} and w.id=${id} and w.current_task=${action.task} and w.status='waiting' and not w.held and w.revision=${action.revision} for update of w`,
          )
        ).rows;
        if (!run) return 'revisionConflict' as const;
        if(!!run.coordinator!==team)return 'forbidden' as const;
        if(action.approve&&run.devicePending)return 'busy' as const;
        if(!action.approve&&run.devicePending)await tx.execute(sql`update device_review set finished=now(),cancelled_by=${actor} where chain_id=${id} and owner_id=${owner} and task_id=${action.task} and finished is null`);
        if(action.approve && !await freshSources(tx,owner,action.task))return 'revisionConflict' as const;
        if(team){
          if(!run.coordinator||action.approve&&run.coordinator===actor)return 'forbidden' as const;
          const expired=await tx.execute(sql`select 1 from workflow_vote v join work_chain w on w.id=v.chain_id
            where w.id=${id} and v.revision=w.revision and v.reviewer=${actor} and not (${validVote})`);
          if(expired.rowCount){
            await tx.execute(sql`update work_chain set revision=revision+1 where id=${id}`);
            return 'revisionConflict' as const;
          }
          const vote=await tx.execute(sql`insert into workflow_vote(chain_id,revision,reviewer,approved) values(${id},${run.revision},${actor},${action.approve}) on conflict do nothing`);
          if(!vote.rowCount)return 'revisionConflict' as const;
          if(action.approve){
            const votes=(await tx.execute<{reviewer:string}>(sql`select v.reviewer from workflow_vote v join work_chain w on w.id=v.chain_id where v.chain_id=${id} and v.revision=${run.revision} and v.approved and ${validVote} order by v.reviewer`)).rows;
            let valid=0;
            for(const vote of votes)if(await lockWorkspaceManager(tx,owner,vote.reviewer))valid++;
            if(valid<run.quorum)return {id};
          }
        }
        await advance(tx, run, permit, action.approve);
        return { id };
      }
      if (action.action === 'retry') {
        const [item] = (
          await tx.execute<{ url: string; agent: string; objective: string }>(
            sql`select i.url,t.agent_id as agent,g.objective from research_item i join research_group g on g.id=i.group_id join task t on t.id=i.task_id and t.owner_id=g.owner_id where g.owner_id=${owner} and g.id=${id} and i.task_id=${action.task} and (t.state in ('failed','cancelled') or (t.state='completed' and (t.research_ledger->0->>'state') is distinct from 'retrieved')) for update of i`,
          )
        ).rows;
        if (!item) return 'revisionConflict' as const;
        const result = await enqueueTask(
          tx,
          owner,
          {
            requestId: randomUUID(),
            agentId: item.agent,
            objective: item.objective,
            researchUrls: [item.url],
            locale,
          },
          permit,
          isolated,
        );
        if ('error' in result) return result.error;
        await tx.execute(
          sql`update research_item set task_id=${result.id} where group_id=${id} and task_id=${action.task}`,
        );
        return { id };
      }
      if (
        (
          await tx.execute(
            sql`select 1 from task where owner_id=${owner} and request_id=${id} union all select 1 from work_chain where id=${id} union all select 1 from parallel_work where id=${id} union all select 1 from research_group where id=${id} union all select 1 from agent_evaluation where id=${id}`,
          )
        ).rowCount
      )
        return 'idempotencyConflict' as const;
      if(action.action==='fork'){
        const [original]=(await tx.execute<Chain & {history:string[]}>(sql`select q.*,w.history from (${candidate}
          where w.id=${action.original} and w.owner_id=${owner} and w.revision=${action.revision}
          and w.status in ('done','failed','stopped') and not exists(select from atlas_run r where r.id=w.id)
          for update of w) q join work_chain w on w.id=q.id`)).rows;
        const index=action.step-1;
        if(!original||original.history.length<index||!original.plan[index]||original.conversationId||original.coordinator||original.status==='stopped')return 'revisionConflict' as const;
        const history=original.history.slice(0,index);
        const plan=original.plan.map((step,n)=>n<index?step:{...step,review:true});
        const chosen=plan[index]!;
        const source=chosen.source??index;
        const receipts:Chain['receipts']=[];
        let input:string|undefined;
        for(const [n,taskId] of history.entries()){
          const receipt=original.receipts.find(r=>r.task===taskId&&r.step===n+1);
          if(!receipt||!['checked','recorded'].includes(receipt.result))return 'revisionConflict' as const;
          const [old]=(await tx.execute<{reply:string;review:string|null}>(sql`
            select a.reply,t.event_data->>'reviewId' review
            from task t join task_attempt a on a.task_id=t.id and a.number=t.attempt_count
            join agent g on g.id=t.agent_id and g.owner_id=t.owner_id
            where t.owner_id=${owner} and t.id=${taskId} and t.agent_id=${plan[n]!.executor??original.agent}
              and t.rehearsal and t.state='completed' and a.checkpoint_at is not null
              and t.connector_pin is null and t.catalog_connection is null and t.review_connection is null
              and t.project_id is not distinct from ${original.projectId}::uuid and t.conversation_id is null
              and t.provider=g.provider and t.model is not distinct from g.model and t.instructions=g.instructions
              and t.reasoning_effort is not distinct from g.reasoning_effort
              and t.skill_snapshot=coalesce((select jsonb_agg(jsonb_build_object('skillId',s.skill_id,'revision',s.revision,'name',r.name,'instructions',r.instructions) order by s.position)
                from agent_skill s join skill_revision r using(owner_id,skill_id,revision)
                where s.owner_id=t.owner_id and s.agent_id=g.id and s.enabled),'[]'::jsonb)
            for share of t,g,a`)).rows;
          if(!old||!await freshSources(tx,owner,taskId))return 'revisionConflict' as const;
          if(old.review){
            const [review]=await fieldReviews(tx,owner,{id:old.review});
            if(!review||!validReviewAmounts(review.fields))return 'revisionConflict' as const;
          }
          receipts.push(receipt);
          if(n+1===source)input=old.reply;
        }
        if(!input||Array.from(input).length>4000)return 'revisionConflict' as const;
        const executors=[...new Set(plan.slice(index).map(step=>step.executor??original.agent))];
        const available=await tx.execute(sql`select id from agent where owner_id=${owner}
          and id in (${sql.join(executors.map(executor=>sql`${executor}::uuid`),sql`,`)}) for share`);
        if(available.rowCount!==executors.length)return 'notFound' as const;
        if(original.blueprint){
          const [template]=(await tx.execute<{definition:import('@overdot/core').Blueprint}>(sql`select definition from workflow_blueprint where owner_id=${owner} and id=${original.blueprint} and revision=${original.blueprintRevision}`)).rows;
          if(!template||!await matchesSkill(tx,owner,chosen.executor??original.agent,template.definition.steps[index]?.skill))return 'revisionConflict' as const;
        }
        const proof = chosen.expect==='@review'?await evidence(tx,original,source,history[source-1]!):undefined;
        if(chosen.expect==='@review'&&!proof)return 'revisionConflict' as const;
        const previous=chosen.prompt;
        plan[index]={...chosen,prompt:action.objective,condition:undefined,when:undefined,otherwise:undefined};
        const task=await enqueueTask(tx,owner,{...chatLink(original),agentId:chosen.executor??original.agent,locale:original.locale,
          requestId:id,objective:action.objective,eventData:{sourceStep:source,sourceResult:input,
            execution:{branch:'fork',revision:original.revision,sourceTask:history[source-1],planned:previous},
            ...(proof?{verification:proof.verification}:{}),...(action.input?{additionalInput:action.input}:{})}},permit,isolated);
        if('error' in task)return task.error;
        await tx.execute(sql`insert into work_chain(id,owner_id,agent_id,plan,current_task,status,request_cap,history,position,receipts,replay_of,replay_step,previous_prompt,blueprint_id,blueprint_revision)
          values(${id},${owner},${original.agent},${JSON.stringify(plan)}::jsonb,${task.id},'running',${original.requestCap},
          ${JSON.stringify(history)}::jsonb,${index},${JSON.stringify(receipts)}::jsonb,${original.id},${action.step},${previous},${original.blueprint},${original.blueprintRevision})`);
        await tx.execute(sql`insert into workflow_history(chain_id,revision,owner_id,task_id,step,kind,next_task,source_task,reviewer)
          select id,revision,owner_id,current_task,${action.step},'assigned',current_task,${history[source-1]},${!!chosen.independent}
          from work_chain where owner_id=${owner} and id=${id}`);
        return {id};
      }
      if(action.action==='parallel'){
        if(new Set(action.branches.map(b=>b.agent.toLowerCase())).size!==action.branches.length)return 'invalid' as const;
        const tasks=[];
        for(const branch of action.branches){
          const task=await enqueueTask(tx,owner,{
            agentId:branch.agent,requestId:randomUUID(),objective:action.objective+'\n\n'+branch.role,locale,
            project:action.project?{projectId:action.project,includeKnowledge:false}:undefined,
          },permit,isolated);
          if('error' in task)throw new Denied(task.error);
          tasks.push(sql`${task.id}::uuid`);
        }
        await tx.execute(sql`insert into parallel_work(id,owner_id,objective,tasks)
          values(${id},${owner},${action.objective},array[${sql.join(tasks,sql`,`)}])`);
        return {id};
      }
      if (action.action === 'compare') {
        const pair = (await tx.execute<{id:string; revision:number}>(sql`
          select id, profile_revision revision from agent where owner_id=${owner}
          and id in (${action.agent},${action.other}) order by id for share`)).rows;
        if (action.skillControl) {
          if (pair.length!==1 || action.agent.toLowerCase()!==action.other.toLowerCase()) return 'invalid' as const;
          const active=await tx.execute(sql`select 1 from agent_skill where agent_id=${action.agent} and owner_id=${owner} and enabled limit 1`);
          if(!active.rowCount)return 'invalid' as const;
        } else if (pair.length!==2) return 'invalid' as const;
        const tasks = [];
        for (const agentId of [action.agent,action.other]) {
          const task = await enqueueTask(tx,owner,{agentId,locale,requestId:randomUUID(),objective:action.objective},permit,action.skillControl&&tasks.length?{...isolated,omitSkills:true}:isolated);
          if ('error' in task) throw new Denied(task.error);
          tasks.push({id:task.id,revision:pair.find(a=>a.id===agentId.toLowerCase())!.revision});
        }
        const [a,b]=tasks;
        await tx.execute(sql`insert into agent_evaluation(id,owner_id,expected,first_task,second_task,first_revision,second_revision,skill_control)
          values(${id},${owner},${action.expected},${a!.id},${b!.id},${a!.revision},${b!.revision},${!!action.skillControl})`);
        return {id};
      }
      const base = { agentId: action.agent, locale, requestId: id,initiatorId:team?actor:undefined };
      if (action.action === 'batch') {
        await tx.execute(
          sql`insert into research_group(id,owner_id,objective) values(${id},${owner},${action.objective})`,
        );
        for (const url of action.urls) {
          const task = await enqueueTask(
            tx,
            owner,
            { ...base, requestId: randomUUID(), objective: action.objective, researchUrls: [url] },
            permit,
            isolated,
          );
          if ('error' in task) throw new Denied(task.error);
          await tx.execute(
            sql`insert into research_item(group_id,url,task_id) values(${id},${url},${task.id})`,
          );
        }
        return { id };
      }
      if (action.action === 'chain') {
        if(action.conversationId && action.steps.some((step,i)=>step.alternative||step.executor||step.source||step.independent||step.condition||step.when||step.otherwise||step.expect||step.review!==(i>0)))return 'invalid' as const;
        const used = new Set<string>();
        for (const [index, step] of action.steps.entries()) {
          const executor = step.executor ?? action.agent;
          if(step.condition && (!index || step.when) || step.otherwise && !step.when && !step.condition)return 'invalid' as const;
          if(step.expect&&!validCriterion(step.expect,step.independent))return 'invalid' as const;
          if ((step.source && step.source > index) || (!index && executor !== action.agent)) return 'invalid' as const;
          if (step.independent && (index === 0 || used.has(executor))) return 'invalid' as const;
          used.add(executor);
        }
        const agents = await tx.execute(sql`select id from agent where owner_id=${owner} and id in
          (${sql.join([...used].map(id => sql`${id}::uuid`),sql`,`)}) for share`);
        if (agents.rowCount!==used.size) return 'notFound' as const;
      }
      if(action.action==='chain'&&action.includeKnowledge&&!action.reviewId)return 'invalid' as const;
      let thread:Thread|undefined;
      let eventData:Record<string,unknown>|undefined;
      if(action.action==='chain'&&action.reviewId){
        if(action.conversationId)return 'invalid' as const;
        const [record]=await fieldReviews(tx,owner,{id:action.reviewId});
        if(!record)return 'notFound' as const;
        if(!validReviewAmounts(record.fields))return 'revisionConflict' as const;
        thread={conversationId:null,projectId:record.project};
        eventData={reviewId:record.id,page:record.page,document:record.digest,fields:record.fields.map(({label,value,state})=>({label,value,state}))};
      }
      if(action.action==='chain'&&action.conversationId){
        [thread]=(await tx.execute<Thread>(sql`select id as "conversationId",project_id as "projectId" from conversation
          where owner_id=${owner} and agent_id=${action.agent} and id=${action.conversationId} for share`)).rows;
        if(!thread)return 'notFound' as const;
      }
      const first = await enqueueTask(
        tx,
        owner,
        { ...base,...(thread&&chatLink(thread)),
          ...(thread?.projectId&&action.action==='chain'&&action.includeKnowledge?{project:{projectId:thread.projectId,includeKnowledge:true}}:{}), eventData, objective: action.action === 'dryRun' ? action.objective : action.steps[0]!.prompt },
        permit,
        { ...isolated, preview: action.action === 'dryRun' ? action.draft : undefined },
      );
      if ('error' in first) return first.error;
      if (action.action === 'dryRun') return { id: first.id };
      await tx.execute(
        sql`insert into work_chain(id,owner_id,agent_id,plan,current_task,status,request_cap) values(${id},${owner},${action.agent},${JSON.stringify(action.steps)}::jsonb,${first.id},'running',${action.requestCap ?? 16})`,
      );
      if(team){
        const [policy]=(await tx.execute<{quorum:number}>(sql`select (limits->>'quorum')::int quorum from task_policy where owner_id=${owner} and scope='workspace'`)).rows;
        const quorum=Math.max(action.quorum??1,policy?.quorum??1);
        const managers=(await tx.execute<{n:number}>(sql`select 1+count(*)::int n from organization_member m join workspace w on w.organization_id=m.organization_id where w.owner_id=${owner} and m.role='admin'`)).rows;
        if((managers[0]?.n??0)<=quorum)throw new Denied('forbidden');
        const reviewed=action.steps.map((s,i)=>({...s,review:i>0}));
        await tx.execute(sql`update work_chain set coordinator=${actor},quorum=${quorum},plan=${JSON.stringify(reviewed)}::jsonb where owner_id=${owner} and id=${id}`);
      }
      if(command.action==='useBlueprint')await tx.execute(sql`update work_chain set blueprint_id=${command.template},blueprint_revision=${command.revision} where owner_id=${owner} and id=${id}`);
      await recordStep(tx,owner,id,first.id,'assigned');
      return { id };
    });
  } catch (e) {
    if (e instanceof Denied) return e.reason;
    throw e;
  }
}
export async function decisionView(db: Database, owner: string) {
  const [activity] = (await db.execute<{ completed: number; failed: number; active: number }>(sql`
    select count(*) filter(where state='completed')::int completed,
    count(*) filter(where state='failed')::int failed,
    count(*) filter(where state='running')::int active
    from task where owner_id=${owner} and (state='running' or finished_at>=now()-interval '24 hours')`)).rows;
  const decisions = (await db.execute<Chain & { history: string[] }>(sql`
    select q.*,w.history from (${candidate} where w.owner_id=${owner} and (w.held or w.status='waiting')) q
    join work_chain w on w.id=q.id order by w.created_at`)).rows;
  return { activity: activity!, decisions };
}

export async function flowView(db: Database, owner: string) {
  const chains = (
    await db.execute<Chain & { history: string[] }>(
      sql`select q.*,w.history from (${candidate} where w.owner_id=${owner}) q join work_chain w on w.id=q.id order by q.escalated desc,(q.held or q.status='waiting') desc,(q.status='running') desc,w.created_at desc limit 60`,
    )
  ).rows;
  const batches = (
    await db.execute<{
      id: string;
      task: string;
      objective: string;
      url: string;
      source: string;
      state: import('@overdot/core').TaskState;
      reply: string;
      ok: boolean;
    }>(sql`with recent as (select * from research_group where owner_id=${owner} order by created_at desc limit 8)
 select g.id,t.id task,g.objective,i.url,coalesce(t.research_ledger->0->'content'->>'finalUrl',i.url) source,t.state,left(a.reply,1200) reply,coalesce(t.research_ledger->0->>'state'='retrieved',false) ok from recent g join research_item i on g.id=i.group_id join task t on t.id=i.task_id and t.owner_id=g.owner_id left join task_attempt a on a.task_id=t.id and a.number=t.attempt_count order by g.created_at desc,g.id,i.url`)
  ).rows;
  return { chains, batches };
}

type Profile = Pick<typeof agents.$inferSelect, 'name' | 'description' | 'instructions' | 'appearance' | 'provider' |
  'model' | 'reasoningEffort' | 'knowledgeAccess' | 'acceptDelegation' | 'maxChildren' | 'toolLimit' | 'skillAssignmentsVersion'>;

export async function agentVersions(db:Database, owner:string, agent:string) {
  return (await db.execute<{revision:number; saved:string; profile:Profile}>(sql`
    select revision, saved_at::text saved, profile from agent_profile_revision
    where owner_id=${owner} and agent_id=${agent} order by revision desc`)).rows;
}

export async function evaluations(db:Pick<Database,'execute'>, owner:string) {
  return (await db.execute<{
    id:string; task:string; agent:string; name:string|null; state:import('@overdot/core').TaskState;
    objective:string; expected:string; reply:string|null; matched:boolean|null; revision:number; current:number;
    instructions:string; requests:number; model:string|null; provider:Profile['provider']; control:boolean; adjusted:boolean|null; reviewed:boolean;
    skills:{name:string;revision:number}[]; tokens:number|null; duration:number|null; attempt:number;
  }>(sql`
    with recent as (select * from agent_evaluation where owner_id=${owner} order by created_at desc,id desc limit 10)
    select e.id,t.id task,t.agent_id agent,t.agent_name name,t.state,t.objective,t.model,t.provider,e.expected,left(a.reply,1200) reply,
      exists(select 1 from evaluation_skill_decision d where d.owner_id=e.owner_id and d.task_id=t.id) reviewed,
      e.skill_control and t.id=e.second_task as control,t.id=any(e.adjustments) as adjusted,t.attempt_count as attempt,
      coalesce((select jsonb_agg(jsonb_build_object('name',s->>'name','revision',s->'revision')) from jsonb_array_elements(t.skill_snapshot) as s),'[]'::jsonb) skills,
      (select round(sum(extract(epoch from finished_at-started_at))*1000)::float8 from task_attempt where task_id=t.id and finished_at is not null) duration,
      (select sum((usage->>'inputTokens')::float8+(usage->>'outputTokens')::float8) from task_attempt where task_id=t.id and model_requests>0) tokens,
      case when t.state='completed' then strpos(lower(a.reply),lower(e.expected))>0 end matched,
      case when e.first_task=t.id then first_revision else second_revision end revision,
      g.profile_revision as current,g.instructions,
      (select coalesce(sum(model_requests),0)::int from task_attempt where task_id=t.id) requests
    from recent e join task t on t.owner_id=e.owner_id and t.id in(e.first_task,e.second_task)
    join agent g on g.id=t.agent_id and g.owner_id=e.owner_id
    left join task_attempt a on a.task_id=t.id and a.number=t.attempt_count
    order by e.created_at desc,e.id,(e.first_task=t.id) desc`)).rows;
}

export function repeatedMisses(results:Awaited<ReturnType<typeof evaluations>>,threshold=2){
  const suggestions:{task:string;previous:string;agent:string;name:string|null;revision:number;expected:string}[]=[];
  const latest=new Map<string,typeof results>();
  for(const row of results){
    if(row.control||row.revision!==row.current)continue;
    const key=JSON.stringify([row.agent,row.objective,row.expected]);
    const history=latest.get(key)??[];
    history.push(row);
    latest.set(key,history);
    const first=history[0];
    if(history.length===threshold&&first&&!first.reviewed&&history.every(r=>r.matched===false)&&new Set(history.map(r=>r.task)).size===threshold)
      suggestions.push({task:first.task,previous:row.task,agent:first.agent,name:first.name,revision:first.revision,expected:first.expected});
  }
  return suggestions;
}
