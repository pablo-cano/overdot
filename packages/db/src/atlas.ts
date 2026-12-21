import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { repeatedObservation, atlasPlan, atlasReply, type AtlasInput, type AtlasDefinition, type FlowAction, type Locale, type ModelPermission } from '@overdot/core';
import { artifactStorageEnabled, deploymentPolicy, remoteStorage } from '@overdot/core/config';
import type { Database } from './database';
import type { TaskTransaction } from './task-storage';
import { enqueueTask } from './tasks';

const recipe={
  revision:1,columns:['market','returned','total'],markets:['A','B'],
  checks:['integers','positiveTotal','returnedWithinTotal','compareFractions'],
  steps:['assign','compare','verify','report'],roles:['Nova','Vega','Leo','Vega'],
  review:{independent:true,humanBeforeReport:true},
} as const;

export async function freezeRecipe(tx:TaskTransaction,owner:string,id:string) {
  await tx.execute(sql`update atlas_run set recipe=${JSON.stringify(recipe)}::jsonb
    where owner_id=${owner} and id=${id} and recipe is null`);
}

type Run = {
  definition:AtlasDefinition|null; verified:boolean; reusable:boolean; id:string; project:string; version:number; input:AtlasInput; pdf:boolean;
  team:string[]; status:'running'|'waiting'|'done'|'stopped'|'failed';
  task:string; revision:number; position:number; history:string[]; file:string|null; blocked:boolean;
};

const columns=sql`select exists(
  select 1 from task check_task join task source on source.id=(w.history->>1)::uuid and source.owner_id=w.owner_id
  join task_attempt result on result.task_id=source.id and result.number=source.attempt_count
  where check_task.id=coalesce((w.history->>2)::uuid,w.current_task) and check_task.owner_id=w.owner_id
    and check_task.agent_id=(w.plan->2->>'executor')::uuid and source.agent_id=(w.plan->1->>'executor')::uuid
    and check_task.state='completed' and source.state='completed' and w.position>=2
    and check_task.event_data->'atlasComparison'=jsonb_strip_nulls(jsonb_build_object('position',2,'version',r.version,'input',r.input,'previous',result.reply,'definition',r.definition))
    and (source.event_data->'atlasComparison'->'definition') is not distinct from r.definition
    and source.event_data->'atlasComparison'->'input'=r.input
    and source.event_data->'atlasComparison'->'version'=to_jsonb(r.version)
    and source.event_data->'atlasComparison'->>'position'='1'
  ) as verified,coalesce(r.recipe=${JSON.stringify(recipe)}::jsonb,false) reusable,r.definition,r.id,r.project_id as project,r.version,r.input,r.pdf,w.status,w.position,w.revision,w.history,
  w.current_task task,w.blocked,array(select s->>'executor' from jsonb_array_elements(w.plan) s limit 3) team,
  (select id from artifact where owner_id=w.owner_id and task_id=w.current_task and state='ready' and format='pdf' limit 1) as file
  from atlas_run r join work_chain w on w.owner_id=r.owner_id and w.id=r.id`;

export async function atlasView(db:Database,owner:string) {
  return (await db.execute<Run>(sql`${columns} where r.owner_id=${owner} and
    (r.version in (select version from atlas_run where owner_id=${owner} order by version desc limit 40)
     or r.version in (select max(version) from atlas_run where owner_id=${owner} group by project_id,recipe is not null))
    order by version desc`)).rows;
}

async function current(tx:TaskTransaction,owner:string,project?:string) {
  return (await tx.execute<Run>(sql`${columns} where r.owner_id=${owner} and ${project?sql`r.project_id=${project}`:sql`r.definition is null`} order by version desc limit 1 for update of w`)).rows[0];
}

async function permitted(tx:TaskTransaction,owner:string,team:string[],project:string) {
  const members=await tx.execute(sql`select id from agent where owner_id=${owner} and profile_revision=1
    and id=any(${sql.param(team)}::uuid[]) and provider='deterministic' and not knowledge_access
    and exists(select from project where owner_id=${owner} and id=${project}) order by id for share`);
  return members.rowCount===3;
}

export async function startAtlas(tx:TaskTransaction,owner:string,form:Extract<FlowAction,{action:'atlas'}>,locale:Locale,permit:ModelPermission) {
  if (deploymentPolicy().commercial) return;
  const definition=form.definition;
  const [base]=definition&&form.previous?(await tx.execute<{project:string}>(sql`select project_id project from atlas_run where id=${form.previous} and owner_id=${owner} and definition is not null`)).rows:[];
  const last=definition&&!base?undefined:await current(tx,owner,base?.project);
  if(definition&&last&&(['metric','part','total','first','second'] as const).some(k=>definition[k]!==last.definition?.[k]))return;
  if ((last?.id ?? null)!==form.previous || last?.status==='running' || last?.status==='waiting' ||
    (await tx.execute(sql`select 1 from work_chain where id=${form.id} union all select 1 from task where owner_id=${owner} and request_id=${form.id}`)).rowCount) return;
  const [template]=last?(await tx.execute<{id:string}>(sql`select r.id from atlas_run r
    join work_chain w on w.owner_id=r.owner_id and w.id=r.id and w.status='done'
    where r.owner_id=${owner} and r.project_id=${last.project} and r.recipe=${JSON.stringify(recipe)}::jsonb order by version desc limit 1 for share of r`)).rows:[];
  if (!form.confirmed || template?.id!==form.recipe || (last && repeatedObservation(last,form.input,definition))) return;
  const project=last?.project ?? randomUUID();
  const team=last?.team ?? [randomUUID(),randomUUID(),randomUUID()];
  if (!last) {
    await tx.execute(sql`insert into project(id,owner_id,name) values(${project},${owner},'Atlas')`);
    for (const [i,name] of ['Nova','Vega','Leo'].entries()) {
      await tx.execute(sql`insert into agent(id,owner_id,name,knowledge_access,tool_limit) values(${team[i]},${owner},${name},false,1)`);
    }
  }
  if (!await permitted(tx,owner,team,project)) return;
  const version=(await tx.execute<{v:number}>(sql`select coalesce(max(version),0)+1 v from atlas_run where owner_id=${owner}`)).rows[0]!.v;
  const plan=atlasPlan(locale,version,definition).map((prompt,i)=>({prompt,executor:team[recipe.roles.indexOf(recipe.roles[i]!)]!,review:recipe.steps[i]==='report',independent:recipe.steps[i]==='verify'}));
  const first=await enqueueTask(tx,owner,{requestId:form.id,locale,agentId:team[0]!,objective:plan[0]!.prompt,
    project:{projectId:project,includeKnowledge:false},eventData:{atlasComparison:{definition,input:form.input,position:0,version,previous:''}}},
    permit,{toolLimit:1,maxChildren:0,isolated:true,atlas:true});
  if ('error' in first) return;
  await tx.execute(sql`insert into work_chain(id,owner_id,agent_id,plan,current_task,status,request_cap)
    values(${form.id},${owner},${team[0]},${JSON.stringify(plan)}::jsonb,${first.id},'running',1)`);
  await tx.execute(sql`insert into atlas_run(id,owner_id,project_id,version,input,definition,pdf)
    values(${form.id},${owner},${project},${version},${JSON.stringify(form.input)}::jsonb,${definition?JSON.stringify(definition):null}::jsonb,${artifactStorageEnabled() && !remoteStorage()})`);
  return first.id;
}

export async function atlasHandoff(tx:TaskTransaction,run:{id:string;owner:string;position:number;reply:string;locale:Locale;task:string}) {
  const [row]=(await tx.execute<Run>(sql`${columns} where r.id=${run.id} and r.owner_id=${run.owner}`)).rows;
  if (!row) return;
  const {version,input,project,team}=row;
  const definition=row.definition??undefined;
  const position=run.position+1;
  const expected=atlasReply({definition,input,version,position:0,previous:''},run.locale);
  const comparison=atlasReply({definition,input,version,position:1,previous:expected!},run.locale);
  const review=atlasReply({definition,input,version,position:2,previous:comparison!},run.locale);
  if ((run.position===2 && !row.verified) || row.position!==run.position || row.task!==run.task || run.reply!==[expected,comparison,review][run.position] || !await permitted(tx,run.owner,team,project)) return false;
  return {project:{projectId:project,includeKnowledge:false},eventData:{atlasComparison:{definition,input,position,version,previous:run.reply}},
    ...(position===3 && row.pdf && !remoteStorage() && {documentFormat:'pdf' as const})};
}

export async function removeAtlas(tx:TaskTransaction,owner:string,id:string) {
  const [base]=(await tx.execute<{project:string}>(sql`select project_id project from atlas_run where owner_id=${owner} and id=${id}`)).rows;
  if(!base)return false;
  const last=await current(tx,owner,base.project);
  if (!last || last.id!==id || last.status==='running') return false;
  const {project,team}=last;
  const rows=(await tx.execute<{task:string}>(sql`select unnest(array[w.current_task]||array(select jsonb_array_elements_text(w.history)::uuid)) task
    from work_chain w join atlas_run r on w.id=r.id and w.owner_id=r.owner_id where r.owner_id=${owner} and r.project_id=${project}`)).rows;
  const ids=rows.map(r=>r.task);
  await tx.execute(sql`delete from work_chain where owner_id=${owner} and id in (select id from atlas_run where owner_id=${owner} and project_id=${project})`);
  await tx.execute(sql`delete from task where owner_id=${owner} and project_id=${project} and rehearsal and id=any(${sql.param(ids)}::uuid[])`);
  await tx.execute(sql`delete from project p where p.id=${project} and owner_id=${owner} and name='Atlas' and objective=''
    and not exists(select from task where project_id=p.id union all select from conversation where project_id=p.id
      union all select from knowledge_entry where project_id=p.id union all select from artifact where project_id=p.id
      union all select from automation where project_id=p.id union all select from project_agent where project_id=p.id
      union all select from memory_rule where project_id=p.id union all select from live_browser where project_id=p.id
      union all select from studio_page where project_id=p.id union all select from site_vault where project_id=p.id)`);
  await tx.execute(sql`delete from agent a where owner_id=${owner} and profile_revision=1 and id=any(${sql.param(team)}::uuid[])
    and not exists(select from task where agent_id=a.id or coding_consent_agent_id=a.id union all select from conversation where agent_id=a.id
      union all select from agent_tool_grant where agent_id=a.id union all select from agent_collaborator where a.id in (agent_id,collaborator_id)
      union all select from automation where agent_id=a.id union all select from coding_profile where agent_id=a.id
      union all select from agent_skill where agent_id=a.id union all select from project_agent where agent_id=a.id
      union all select from studio_connector where agent_id=a.id union all select from memory_rule where agent_id=a.id
      union all select from navigation_profile where agent_id=a.id union all select from live_browser where agent_id=a.id
      union all select from site_vault where agent_id=a.id union all select from agent_fallback where agent_id=a.id
      union all select from work_chain where agent_id=a.id or plan @> jsonb_build_array(jsonb_build_object('executor',a.id)))`);
  return true;
}
