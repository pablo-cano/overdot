import { databaseOptions } from './connection';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { deploymentFence } from '@overdot/core/config';
import { assertDatabaseTarget } from './deployment';

export { configuredStore } from './storage';
export { assertArtifactTarget, assertDatabaseTarget } from './deployment';

export function connectDatabase(connectionString: string,options:{transactionPooling?:boolean}={}) {
  const identity=deploymentFence();
  const pool = new Pool({...databaseOptions(connectionString),max:8,connectionTimeoutMillis:5000,onConnect:(client)=>assertDatabaseTarget(client,identity),...(options.transactionPooling?{query_timeout:9500}:{statement_timeout:8000})});
  pool.on('connect', client => client.on('error', () => console.error(JSON.stringify({ event: 'database_connection_error' }))));
  pool.on('error', () => console.error(JSON.stringify({ event: 'database_idle_connection_error' })));
  const db = drizzle(pool);
  db.transaction = async (transaction, config) => {
    const client = await pool.connect();
    let completed = false;
    try {
      const result = await drizzle(client).transaction(transaction, config);
      completed = true;
      return result;
    } finally {
      client.release(!completed);
    }
  };
  return { db, close: () => pool.end() };
}

export type Database = ReturnType<typeof connectDatabase>['db'];

export async function assertDatabaseReady(db: Database) {
  await db.execute(sql`select atlas_run.definition, task.order_revision, task.priority, task.queue_rank,
    agent.budget_revision, project.reserved_requests, task_order_change.operation, parallel_work.incomplete,
    agent_evaluation.skill_control, agent_evaluation.adjustments, evaluation_skill_decision.accepted
    from atlas_run, task, agent, project, task_order_change, parallel_work, agent_evaluation, evaluation_skill_decision limit 0`);
  await db.execute(sql`select held, direction, revision, request_cap, receipts from work_chain limit 0`);
  await db.execute(sql`select agent.profile_revision, agent_evaluation.expected from agent, agent_evaluation limit 0`);
  await db.execute(sql`select community_home.revision, password_recovery.digest from community_home, password_recovery limit 0`);
  await db.execute(sql`select task.rehearsal,workspace_skill.archived,task.connector_pin,project.team_revision,agent.skill_assignments_version, conversation_turn.skill_snapshot, task.skill_snapshot, agent_skill.position, skill_revision.revision, workspace_skill.id
    from project,agent, conversation_turn, task, agent_skill, skill_revision, workspace_skill limit 0`);
  await db.execute(sql`select workspace.preferred_provider, task.project_id, conversation.project_id, agent.model, task.reasoning_effort, conversation_turn.failure, task.parent_id, task.scheduled_for, agent_collaborator.agent_id, automation.next_at, coding_repository.verification_policy, github_connection.generation, github_job.state, github_publication.fingerprint, web_search.evidence, task.attachment_ids, artifact.sha256, artifact_deletion.id, artifact_pdf.page_count, artifact_pdf_page.number, organization.id, task.initiator_id, workspace_capability.allowance, workspace_usage.metric
    from workspace, task, conversation, agent, conversation_turn, project, knowledge_entry, knowledge_revision, model_provider, local_operator, mcp_connection, tool_work, agent_collaborator, automation, automation_occurrence, coding_repository, github_connection, github_job, github_publication, web_search, artifact, artifact_deletion, artifact_pdf, artifact_pdf_page, organization, workspace_capability, workspace_usage limit 0`);
  await db.execute(sql`select task_attempt.document_pages, skill_trial.simulation, mcp_effect.reconciled_at, mcp_effect.reconciled_by
    from task_attempt, skill_trial, mcp_effect limit 0`);
  await db.execute(sql`select field_review.digest, learning_case.sample, case_execution.profile, project.reference_policy,
    conversation_turn.selection, task_attempt.selection, work_chain.replay_step, work_chain.blueprint_revision, workflow_blueprint.definition
    from field_review, learning_case, case_execution, project, conversation_turn, task_attempt, work_chain, workflow_blueprint limit 0`);
  await db.execute(sql`select account_view.simple, conversation_start.request_id, dot_dictation.state, dot_transcription_service.available_until
    from account_view, conversation_start, dot_dictation, dot_transcription_service limit 0`);
  await db.execute(sql`select work_chain.coordinator,task_policy.limits,workflow_vote.reviewer from work_chain,task_policy,workflow_vote limit 0`);
  await db.execute(sql`select external_app.digest,external_action.nonce,external_audit.operation from external_app,external_action,external_audit limit 0`);
  await db.execute(sql`select task.admission,task_policy.reserved from task,task_policy limit 0`);
  await db.execute(sql`select paired_device.digest,device_review.result from paired_device,device_review limit 0`);
  await db.execute(sql`select rule_history.version,rule_origin.task_id from rule_history,rule_origin limit 0`);
  await db.execute(sql`select model_route from task limit 0`);
  await db.execute(sql`select requests,request_cap,parallelism from evaluation_budget limit 0`);
  await db.execute(sql`select archived from workflow_blueprint limit 0`);
  await db.execute(sql`select threshold,correction from learning_preference,rule_origin limit 0`);
  await db.execute(sql`select capacity,active from worker_sample limit 0`);
}
