import type { StoredHome } from '@overdot/core';
import { locales, limits, providers, turnStates, attemptStates, maxTaskAttempts, taskEventKinds, taskFailures, taskStates, knowledgeKinds, projectLimits, reasoningEfforts, modelConnectionStates, type ReasoningEffort, approvalStates, controlledTools, type ControlledTool, type ToolArguments, type ToolOutput, executionLimits, researchLimits, reportLimits, reportFormats, type ModelUsage, type ResearchSource, type SearchEvidence, type ReportFormat, type ArtifactFormat, type DocumentFormat, type DocumentCitation, artifactLimits, artifactFormats } from '@overdot/core';
import { skillLimits, type RealtimeModel, type SkillRevision } from '@overdot/core';
import type { AgentAppearance } from '@overdot/core/appearance';
import { automationLimits, occurrenceOutcomes, type AutomationRule, type MissedPolicy } from '@overdot/core/automation';
import type { CodingActivity, CodingBudget, CodingEvidence, CodingResult } from '@overdot/core/coding';
import type { GitHubAppInventory, GitHubInstallationPreview, GitHubOnboardingState, GitHubJobResult, GitHubRepository, GitHubRequest, GitHubSource, PublicationParameters, PublicationReceipt, PublicationState, RepositoryFiles, RepoReference, ReviewPolicy } from '@overdot/core/trust';
import { sql } from 'drizzle-orm';
import { bigint, boolean, check, foreignKey, index, integer, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid, type PgColumn } from 'drizzle-orm/pg-core';

const time = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export const user = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  createdAt: time('created_at').notNull().defaultNow(),
  updatedAt: time('updated_at').notNull().defaultNow(),
});

export const session = pgTable('session', {
  id: text('id').primaryKey(),
  expiresAt: time('expires_at').notNull(),
  token: text('token').notNull().unique(),
  createdAt: time('created_at').notNull().defaultNow(),
  updatedAt: time('updated_at').notNull().defaultNow(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
}, (table) => [index('session_user_idx').on(table.userId)]);

export const account = pgTable('account', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: time('access_token_expires_at'),
  refreshTokenExpiresAt: time('refresh_token_expires_at'),
  scope: text('scope'),
  password: text('password'),
  createdAt: time('created_at').notNull().defaultNow(),
  updatedAt: time('updated_at').notNull().defaultNow(),
}, (table) => [index('account_user_idx').on(table.userId), unique().on(table.providerId, table.accountId)]);

export const verification = pgTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: time('expires_at').notNull(),
  createdAt: time('created_at').notNull().defaultNow(),
  updatedAt: time('updated_at').notNull().defaultNow(),
}, (table) => [index('verification_identifier_idx').on(table.identifier)]);

export const authSchema = { user, session, account, verification };

export const provider = pgEnum('agent_provider', providers);
export const reasoningEffort = pgEnum('reasoning_effort', reasoningEfforts);
export const taskFailure = pgEnum('task_failure', taskFailures);

export const workspaces = pgTable('workspace', {
  ownerId: text('owner_id').primaryKey(),
  organizationId: uuid('organization_id').unique(),
  personalAccountId: text('personal_account_id').generatedAlwaysAs(sql`case when organization_id is null then owner_id else null end`).references(()=>user.id,{onDelete:'cascade'}),
  preferredProvider: provider('preferred_provider').notNull().default('deterministic'),
  preferredModel: text('preferred_model'),
  preferredEffort: reasoningEffort('preferred_effort'),
  createdAt: time('created_at').notNull().defaultNow(),
});

export const projects = pgTable('project', {
  id: uuid('id').primaryKey().defaultRandom(),
  ownerId: text('owner_id').notNull().references(() => workspaces.ownerId, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  objective: text('objective').notNull().default(''),
  createdAt: time('created_at').notNull().defaultNow(),
  updatedAt: time('updated_at').notNull().defaultNow(),
}, (table) => [
  unique().on(table.ownerId, table.id),
  index('project_owner_recent_idx').on(table.ownerId, table.createdAt.desc(), table.id.desc()),
  check('project_name_length', sql`btrim(${table.name}) <> '' and char_length(${table.name}) <= ${sql.raw(String(projectLimits.name))}`),
  check('project_objective_length', sql`char_length(${table.objective}) <= ${sql.raw(String(projectLimits.objective))}`),
]);

export const knowledgeKind = pgEnum('knowledge_kind', knowledgeKinds);

const knowledgeContent = () => ({
  kind: knowledgeKind('kind').notNull(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  source: text('source').notNull(),
});

export function knowledgeSearchDocument({ title, body }: { title: PgColumn; body: PgColumn }) {
  return sql`to_tsvector('simple'::regconfig, ${title} || ' ' || ${body})`;
}

export const knowledgeEntries = pgTable('knowledge_entry', {
  id: uuid('id').primaryKey().defaultRandom(),
  ownerId: text('owner_id').notNull(),
  projectId: uuid('project_id').notNull(),
  version: integer('version').notNull().default(1),
  ...knowledgeContent(),
  createdAt: time('created_at').notNull().defaultNow(),
  updatedAt: time('updated_at').notNull().defaultNow(),
}, (table) => [
  foreignKey({ columns: [table.ownerId, table.projectId], foreignColumns: [projects.ownerId, projects.id], name: 'knowledge_owned_project_fk' }).onDelete('cascade'),
  index('knowledge_project_recent_idx').on(table.ownerId, table.projectId, table.updatedAt.desc(), table.id.desc()),
  index('knowledge_text_idx').using('gin', knowledgeSearchDocument(table)),
  check('knowledge_positive_version', sql`${table.version} > 0`),
  check('knowledge_title_length', sql`btrim(${table.title}) <> '' and char_length(${table.title}) <= ${sql.raw(String(projectLimits.knowledgeTitle))}`),
  check('knowledge_body_length', sql`btrim(${table.body}) <> '' and char_length(${table.body}) <= ${sql.raw(String(projectLimits.knowledgeBody))}`),
  check('knowledge_source_length', sql`btrim(${table.source}) <> '' and char_length(${table.source}) <= ${sql.raw(String(projectLimits.knowledgeSource))}`),
]);

export const knowledgeRevisions = pgTable('knowledge_revision', {
  entryId: uuid('entry_id').notNull().references(() => knowledgeEntries.id, { onDelete: 'cascade' }),
  version: integer('version').notNull(),
  ...knowledgeContent(),
  recordedAt: time('recorded_at').notNull(),
}, (table) => [
  primaryKey({ columns: [table.entryId, table.version] }),
  check('knowledge_revision_positive_version', sql`${table.version} > 0`),
]);

export const locale = pgEnum('conversation_locale', locales);
export const turnState = pgEnum('turn_state', turnStates);

export const agents = pgTable('agent', {
  id: uuid('id').primaryKey().defaultRandom(),
  ownerId: text('owner_id').notNull().references(() => workspaces.ownerId, { onDelete: 'cascade' }),
  name: text('name'),
  instructions: text('instructions').notNull().default(''),
  description: text('description').notNull().default(''),
  appearance: jsonb('appearance').$type<AgentAppearance>(),
  skillAssignmentsVersion: integer('skill_assignments_version').notNull().default(0),
  acceptDelegation: boolean('accept_delegation').notNull().default(false),
  knowledgeAccess: boolean('knowledge_access').notNull().default(true),
  maxChildren: integer('max_children').notNull().default(0),
  toolLimit: integer('tool_limit').notNull().default(6),
  provider: provider('provider').notNull().default('deterministic'),
  model: text('model'),
  reasoningEffort: reasoningEffort('reasoning_effort'),
  createdAt: time('created_at').notNull().defaultNow(),
}, (table) => [
  unique().on(table.ownerId, table.id),
  uniqueIndex('agent_default_per_owner').on(table.ownerId).where(sql`${table.name} is null`),
  check('agent_model_scope', sql`(${table.model} is null or ${table.provider} <> 'deterministic') and (${table.reasoningEffort} is null or ${table.model} is not null)`),
  check('agent_name_length', sql`${table.name} is null or char_length(${table.name}) between 1 and ${sql.raw(String(limits.name))}`),
  check('agent_instructions_length', sql`char_length(${table.instructions}) <= ${sql.raw(String(limits.instructions))}`),
  check('agent_skill_assignments_version', sql`${table.skillAssignmentsVersion} >= 0`),
  check('agent_appearance_object', sql`${table.appearance} is null or (jsonb_typeof(${table.appearance}) = 'object' and octet_length(${table.appearance}::text) <= 4096)`),
  check('agent_execution_limits', sql`${table.maxChildren} between 0 and ${sql.raw(String(executionLimits.children))} and ${table.toolLimit} between 1 and ${sql.raw(String(executionLimits.toolCalls))}`),
]);

export const workspaceSkills = pgTable('workspace_skill', {
  archived:boolean('archived').notNull().default(false),
  ownerId: text('owner_id').notNull().references(() => workspaces.ownerId, { onDelete: 'cascade' }),
  id: uuid('id').notNull().defaultRandom(),
}, (table) => [primaryKey({ columns: [table.ownerId, table.id] })]);

export const skillRevisions = pgTable('skill_revision', {
  ownerId: text('owner_id').notNull(),
  skillId: uuid('skill_id').notNull(),
  revision: integer('revision').notNull(),
  name: text('name').notNull(),
  instructions: text('instructions').notNull(),
}, (table) => [
  primaryKey({ columns: [table.ownerId, table.skillId, table.revision] }),
  foreignKey({ columns: [table.ownerId, table.skillId], foreignColumns: [workspaceSkills.ownerId, workspaceSkills.id], name: 'revision_owned_skill_fk' }).onDelete('cascade'),
  check('skill_revision_positive', sql`${table.revision} > 0`),
  check('skill_name_length', sql`btrim(${table.name}) <> '' and char_length(${table.name}) <= ${skillLimits.name}`),
  check('skill_instructions_length', sql`btrim(${table.instructions}) <> '' and char_length(${table.instructions}) <= ${skillLimits.instructions}`),
]);

export const agentSkills = pgTable('agent_skill', {
  ownerId: text('owner_id').notNull(),
  agentId: uuid('agent_id').notNull(),
  skillId: uuid('skill_id').notNull(),
  revision: integer('revision').notNull(),
  position: integer('position').notNull(),
  enabled: boolean('enabled').notNull(),
}, (table) => [
  primaryKey({ columns: [table.agentId, table.skillId] }),
  unique().on(table.agentId, table.position),
  foreignKey({ columns: [table.ownerId, table.agentId], foreignColumns: [agents.ownerId, agents.id], name: 'assignment_owned_agent_fk' }).onDelete('cascade'),
  foreignKey({ columns: [table.ownerId, table.skillId, table.revision], foreignColumns: [skillRevisions.ownerId, skillRevisions.skillId, skillRevisions.revision], name: 'assignment_owned_revision_fk' }).onDelete('cascade'),
  index('agent_skill_revision_idx').on(table.ownerId, table.skillId, table.revision),
  check('skill_assignment_position', sql`${table.position} >= 0 and ${table.position} < ${skillLimits.assignments}`),
]);

export const agentCollaborators = pgTable('agent_collaborator', {
  ownerId: text('owner_id').notNull(),
  agentId: uuid('agent_id').notNull(),
  collaboratorId: uuid('collaborator_id').notNull(),
}, (table) => [
  primaryKey({ columns: [table.agentId, table.collaboratorId] }),
  foreignKey({ columns: [table.ownerId, table.agentId], foreignColumns: [agents.ownerId, agents.id], name: 'collaborator_owned_source_fk' }).onDelete('cascade'),
  foreignKey({ columns: [table.ownerId, table.collaboratorId], foreignColumns: [agents.ownerId, agents.id], name: 'collaborator_owned_target_fk' }).onDelete('cascade'),
  check('collaborator_no_self', sql`${table.agentId} <> ${table.collaboratorId}`),
]);

export const conversations = pgTable('conversation', {
  id: uuid('id').primaryKey().defaultRandom(),
  ownerId: text('owner_id').notNull().references(() => workspaces.ownerId, { onDelete: 'cascade' }),
  agentId: uuid('agent_id').notNull(),
  title: text('title').notNull(),
  projectId: uuid('project_id'),
  includeKnowledge: boolean('include_knowledge').notNull().default(false),
  createdAt: time('created_at').notNull().defaultNow(),
  updatedAt: time('updated_at').notNull().defaultNow(),
}, (table) => [
  foreignKey({ columns: [table.ownerId, table.agentId], foreignColumns: [agents.ownerId, agents.id], name: 'conversation_owned_agent_fk' }),
  foreignKey({ columns: [table.ownerId, table.projectId], foreignColumns: [projects.ownerId, projects.id], name: 'conversation_owned_project_fk' }),
  unique('conversation_owner_id_unique').on(table.ownerId, table.id),
  check('conversation_knowledge_scope', sql`not ${table.includeKnowledge} or ${table.projectId} is not null`),
  index('conversation_owner_recent_idx').on(table.ownerId, table.updatedAt.desc(), table.id),
  index('conversation_project_recent_idx').on(table.ownerId, table.projectId, table.updatedAt.desc(), table.id.desc()).where(sql`${table.projectId} is not null`),
]);

export const voiceSessions = pgTable('voice_session', {
  id: uuid('id').primaryKey(),
  conversationId: uuid('conversation_id').notNull(),
  ownerId: text('owner_id').notNull(),
  initiatorId: text('initiator_id').notNull().references(()=>user.id,{onDelete:'cascade'}),
  model: text('model').$type<RealtimeModel>().notNull(),
  locale: locale('locale').notNull(),
  startedAt: time('started_at').notNull().defaultNow(),
  expiresAt: time('expires_at').notNull(),
  finishedAt: time('finished_at'),
  responses: integer('responses').notNull().default(0),
  lastSaved: integer('last_saved').notNull().default(0),
},(table)=>[
  foreignKey({columns:[table.ownerId,table.conversationId],foreignColumns:[conversations.ownerId,conversations.id],name:'voice_scope_fk'}).onDelete('cascade'),
  index('voice_session_owner_recent_idx').on(table.ownerId,table.startedAt.desc()),
  index('voice_session_open_idx').on(table.expiresAt,table.conversationId).where(sql`${table.finishedAt} is null`),
]);

export const turns = pgTable('conversation_turn', {
  selection:jsonb('selection').$type<import('@overdot/core').SelectionSummary>(),
  withoutMemory:boolean('without_memory').notNull().default(false),
  documentPages:jsonb('document_pages').$type<import('@overdot/core').DocumentPages[]>(),
  secondaryProvider:provider('secondary_provider'), originalProvider:provider('original_provider'), secondaryModel:text('secondary_model'), originalModel:text('original_model'),
  id: uuid('id').primaryKey().defaultRandom(),
  initiatorId:text('initiator_id').references(()=>user.id,{onDelete:'restrict'}),
  conversationId: uuid('conversation_id').notNull().references(() => conversations.id, { onDelete: 'cascade' }),
  prompt: text('prompt').notNull(),
  provider: provider('provider').notNull().default('deterministic'),
  model: text('model'),
  reasoningEffort: reasoningEffort('reasoning_effort'),
  instructions: text('instructions').notNull().default(''),
  skills: jsonb('skill_snapshot').$type<SkillRevision[]>().notNull().default([]),
  locale: locale('locale').notNull(),
  state: turnState('state').notNull().default('queued'),
  searchWeb: boolean('search_web').notNull().default(false),
  attachmentIds: jsonb('attachment_ids').$type<string[]>().notNull().default([]),
  documentFormat: text('document_format').$type<DocumentFormat>(),
  stopped: boolean('stopped').notNull().default(false),
  recall: jsonb('recall').$type<{id:string;version:number;start:number;size:number}[]>(),
  modelRequests: integer('model_requests').notNull().default(0),
  usage: jsonb('usage').$type<ModelUsage>(),
  failure: taskFailure('failure'),
  reply: text('reply').notNull().default(''),
  wordCount: integer('word_count'),
  voiceSessionId: uuid('voice_session_id').references(()=>voiceSessions.id,{onDelete:'set null'}),
  createdAt: time('created_at').notNull().defaultNow(),
  startedAt: time('started_at'),
  leaseUntil: time('lease_until'),
  finishedAt: time('finished_at'),
}, (table) => [
  index('turn_conversation_recent_idx').on(table.conversationId, table.createdAt.desc(), table.id),
  index('turn_queued_idx').on(table.createdAt, table.id).where(sql`${table.state} = 'queued'`),
  index('turn_lease_idx').on(table.leaseUntil).where(sql`${table.state} = 'running'`),
  uniqueIndex('turn_one_active_per_conversation').on(table.conversationId).where(sql`${table.state} in ('queued', 'running')`),
  check('turn_prompt_length', sql`char_length(${table.prompt}) between 1 and ${sql.raw(String(limits.prompt))}`),
  check('turn_skill_snapshot_bound', sql`jsonb_typeof(${table.skills}) = 'array' and jsonb_array_length(${table.skills}) <= ${skillLimits.assignments}`),
  check('turn_reply_length', sql`char_length(${table.reply}) <= ${sql.raw(String(limits.reply))}`),
  check('turn_word_count', sql`${table.wordCount} >= 0`),
  check('turn_model_scope', sql`(${table.model} is null or ${table.provider} <> 'deterministic') and (${table.reasoningEffort} is null or ${table.model} is not null)`),
  check('turn_model_budget', sql`${table.modelRequests} between 0 and ${executionLimits.requestsPerPhase} and (${table.usage} is null or ${table.modelRequests} > 0)`),
  check('turn_work_scope', sql`jsonb_typeof(${table.attachmentIds}) = 'array' and jsonb_array_length(${table.attachmentIds}) <= 3 and (not ${table.searchWeb} or ${table.attachmentIds} = '[]'::jsonb) and (${table.documentFormat} is null or ${table.documentFormat} in ('pdf','docx','xlsx','pptx')) and (not ${table.stopped} or ${table.state} = 'failed')`),
  check('turn_failure_scope', sql`${table.failure} is null or ${table.state} = 'failed'`),
  check('turn_state_timestamps', sql`(
    (${table.state} = 'queued' and ${table.startedAt} is null and ${table.leaseUntil} is null and ${table.finishedAt} is null) or
    (${table.state} = 'running' and ${table.startedAt} is not null and ${table.leaseUntil} > ${table.startedAt} and ${table.leaseUntil} is not null and ${table.finishedAt} is null) or
    (${table.state} in ('completed', 'failed') and ${table.startedAt} is not null and ${table.leaseUntil} is null and ${table.finishedAt} >= ${table.startedAt} and ${table.finishedAt} is not null)
  )`),
]);

export const localOperators = pgTable('local_operator', {
  accountId: text('account_id').primaryKey().references(() => user.id, { onDelete: 'restrict' }),
  createdAt: time('created_at').notNull().defaultNow(),
});

export const modelConnection = pgEnum('model_connection_state', modelConnectionStates);
export const modelProviders = pgTable('model_provider', {
  id: provider('id').primaryKey(),
  enabled: boolean('enabled').notNull().default(false),
  defaultModel: text('default_model'),
  connection: modelConnection('connection').notNull().default('unchecked'),
  credentialPresent: boolean('credential_present').notNull().default(false),
  checkedAt: time('checked_at'),
  requested: integer('requested').notNull().default(0),
  processed: integer('processed').notNull().default(0),
});

export const providerModels = pgTable('provider_model', {
  id: text('id').primaryKey(),
  provider: provider('provider').notNull().references(() => modelProviders.id),
  discovered: boolean('discovered').notNull().default(false),
  enabled: boolean('enabled').notNull().default(false),
  efforts: jsonb('efforts').$type<ReasoningEffort[]>().notNull().default([]),
});

export const modelGrants = pgTable('model_grant', {
  accountId: text('account_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  modelId: text('model_id').notNull().references(() => providerModels.id),
}, (table) => [primaryKey({ columns: [table.accountId, table.modelId] })]);

export const operatorEvents = pgTable('operator_event', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  actor: text('actor').notNull().references(() => user.id, { onDelete: 'restrict' }),
  action: text('action').notNull(),
  detail: jsonb('detail').notNull(),
  createdAt: time('created_at').notNull().defaultNow(),
});

export const taskState = pgEnum('task_state', taskStates);
export const attemptState = pgEnum('task_attempt_state', attemptStates);
export const taskEventKind = pgEnum('task_event_kind', taskEventKinds);

export const githubOnboarding = pgTable('github_onboarding', {
  id: boolean('id').primaryKey().default(true),
  state: text('state').$type<GitHubOnboardingState>().notNull().default('unchecked'),
  version: integer('version').notNull().default(0),
  credentialPresent: boolean('credential_present').notNull().default(false),
  inventory: jsonb('inventory').$type<GitHubAppInventory>(),
  preview: jsonb('preview').$type<GitHubInstallationPreview>(),
  installationId: bigint('installation_id', { mode: 'number' }),
  startedAt: time('started_at'),
  checkedAt: time('checked_at'),
}, (table) => [check('github_onboarding_singleton', sql`${table.id}`)]);

export const githubConnections = pgTable('github_connection', {
  id: uuid('id').primaryKey().defaultRandom(),
  ownerId: text('owner_id').notNull().unique().references(() => workspaces.ownerId, { onDelete: 'cascade' }),
  installationId: bigint('installation_id', { mode: 'number' }).notNull(),
  approved: jsonb('approved').$type<number[]>().notNull(),
  granted: jsonb('granted').$type<number[]>().notNull().default([]),
  catalog: jsonb('catalog').$type<GitHubRepository[]>().notNull().default([]),
  enabled: boolean('enabled').notNull().default(true),
  status: text('status').$type<'unchecked' | 'ready' | 'unavailable'>().notNull().default('unchecked'),
  generation: integer('generation').notNull().default(1),
}, (table) => [unique().on(table.ownerId, table.id)]);

export const githubJobs = pgTable('github_job', {
  id: uuid('id').primaryKey().defaultRandom(),
  ownerId: text('owner_id').notNull(),
  connectionId: uuid('connection_id').notNull(),
  generation: integer('generation').notNull(),
  request: jsonb('request').$type<GitHubRequest>().notNull(),
  state: text('state').$type<'queued' | 'running' | 'completed' | 'failed'>().notNull().default('queued'),
  result: jsonb('result').$type<GitHubJobResult>(),
  createdAt: time('created_at').notNull().defaultNow(),
  startedAt: time('started_at'),
}, (table) => [
  foreignKey({ columns: [table.ownerId, table.connectionId], foreignColumns: [githubConnections.ownerId, githubConnections.id], name: 'github_job_owned_connection_fk' }).onDelete('cascade'),
  uniqueIndex('github_job_one_active').on(table.connectionId).where(sql`${table.state} in ('queued','running')`),
]);

export const codingRepositories = pgTable('coding_repository', {
  id: uuid('id').primaryKey(),
  ownerId: text('owner_id').notNull().references(() => workspaces.ownerId, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  revision: text('revision').notNull(),
  branch: text('branch'),
  protectedPlan: text('protected_plan').$type<'addition-v1' | 'repository-v1'>(),
  policy: jsonb('verification_policy').$type<ReviewPolicy>(),
  githubConnectionId: uuid('github_connection_id'),
  githubSource: jsonb('github_source').$type<GitHubSource>(),
  snapshot: jsonb('snapshot').$type<RepositoryFiles>(),
  references: jsonb('repository_references').$type<RepoReference[]>().notNull().default([]),
  knowledge: text('knowledge').notNull().default(''),
  generic: boolean('generic').notNull().default(false),
  enabled: boolean('enabled').notNull().default(true),
  createdAt: time('created_at').notNull().defaultNow(),
}, (table) => [unique().on(table.ownerId, table.id), index('coding_repository_owner_idx').on(table.ownerId, table.createdAt),
  foreignKey({ columns: [table.ownerId, table.githubConnectionId], foreignColumns: [githubConnections.ownerId, githubConnections.id], name: 'coding_github_owned_connection_fk' }),
  check('coding_repository_policy', sql`length(${table.knowledge}) <= 800 and (${table.protectedPlan} is null or ${table.protectedPlan} in ('addition-v1','repository-v1')) and
    (${table.protectedPlan} is not distinct from 'repository-v1') = (${table.policy} is not null) and (${table.githubConnectionId} is null) = (${table.githubSource} is null) and
    (${table.snapshot} is null or ${table.githubConnectionId} is not null) and (${table.protectedPlan} is distinct from 'addition-v1' or not ${table.generic})`),
]);

export const codingProfiles = pgTable('coding_profile', {
  agentId: uuid('agent_id').primaryKey(),
  ownerId: text('owner_id').notNull(),
  repositoryId: uuid('repository_id').notNull(),
  budget: jsonb('budget').$type<CodingBudget>().notNull(),
}, (table) => [
  foreignKey({ columns: [table.ownerId, table.agentId], foreignColumns: [agents.ownerId, agents.id], name: 'profile_owned_agent_fk' }).onDelete('cascade'),
  foreignKey({ columns: [table.ownerId, table.repositoryId], foreignColumns: [codingRepositories.ownerId, codingRepositories.id], name: 'profile_owned_repository_fk' }).onDelete('cascade'),
]);

export const tasks = pgTable('task', {
  secondaryProvider:provider('secondary_provider'), originalProvider:provider('original_provider'), secondaryModel:text('secondary_model'), originalModel:text('original_model'),
  eventData:jsonb('event_data').$type<Record<string,unknown>>(),
  id: uuid('id').primaryKey().defaultRandom(),
  initiatorId:text('initiator_id').references(()=>user.id,{onDelete:'restrict'}),
  ownerId: text('owner_id').notNull().references(() => workspaces.ownerId, { onDelete: 'cascade' }),
  requestId: uuid('request_id').notNull(),
  agentId: uuid('agent_id').notNull(),
  agentName: text('agent_name'),
  provider: provider('provider').notNull(),
  model: text('model'),
  reasoningEffort: reasoningEffort('reasoning_effort'),
  instructions: text('instructions').notNull(),
  skills: jsonb('skill_snapshot').$type<SkillRevision[]>().notNull().default([]),
  locale: locale('locale').notNull(),
  title: text('title').notNull(),
  objective: text('objective').notNull(),
  learn: boolean('learn').notNull().default(false),
  navigation: text('navigation').$type<'temporary'|'remember'>(),
  rehearsal:boolean("rehearsal").notNull().default(false),combined:boolean("combined").notNull().default(false),connectorPin: jsonb('connector_pin').$type<{id:string;revision:number;dynamic?:boolean;extras?:{id:string;revision:number}[]}>(),
  catalogConnection: uuid('catalog_connection'),
  reviewConnection: uuid('review_connection'),
  parentId: uuid('parent_id'),
  conversationId: uuid('conversation_id'),
  collaborators: jsonb('collaborators').$type<string[]>().notNull().default([]),
  maxChildren: integer('max_children').notNull().default(0),
  joining: boolean('joining').notNull().default(false),
  toolLimit: integer('tool_limit').notNull().default(6),
  toolUses: integer('tool_uses').notNull().default(0),
  deadlineAt: time('deadline_at'),
  scheduledFor: time('scheduled_for'),
  scheduleZone: text('schedule_zone'),
  codingRepositoryId: uuid('coding_repository_id'),
  codingConsentId: uuid('coding_consent_id'),
  codingConsentAgentId: uuid('coding_consent_agent_id'),
  includeRepositoryKnowledge: boolean('include_repository_knowledge').notNull().default(false),
  codingBudget: jsonb('coding_budget').$type<CodingBudget>(),
  searchWeb: boolean('search_web').notNull().default(false),
  documentFormat: text('document_format').$type<DocumentFormat>(),
  attachmentIds: jsonb('attachment_ids').$type<string[]>().notNull().default([]),
  researchUrls: jsonb('research_urls').$type<string[]>().notNull().default([]),
  researchLedger: jsonb('research_ledger').$type<ResearchSource[]>().notNull().default([]),
  researchKnowledgeId: uuid('research_knowledge_id').references(()=>knowledgeEntries.id,{onDelete:'set null'}),
  projectId: uuid('project_id'),
  includeKnowledge: boolean('include_knowledge').notNull().default(false),
  state: taskState('state').notNull().default('queued'),
  attemptCount: integer('attempt_count').notNull().default(0),
  availableAt: time('available_at').notNull().defaultNow(),
  leaseUntil: time('lease_until'),
  createdAt: time('created_at').notNull().defaultNow(),
  finishedAt: time('finished_at'),
}, (table) => [
  unique('task_owner_request_unique').on(table.ownerId, table.requestId),
  unique().on(table.ownerId, table.id),
  foreignKey({ columns: [table.ownerId, table.agentId], foreignColumns: [agents.ownerId, agents.id], name: 'task_owned_agent_fk' }),
  foreignKey({ columns: [table.ownerId, table.projectId], foreignColumns: [projects.ownerId, projects.id], name: 'task_owned_project_fk' }),
  foreignKey({ columns: [table.ownerId, table.catalogConnection], foreignColumns: [mcpConnections.ownerId, mcpConnections.id], name: 'task_owned_catalog_fk' }),
  foreignKey({ columns: [table.ownerId, table.reviewConnection], foreignColumns: [mcpConnections.ownerId, mcpConnections.id], name: 'task_owned_review_fk' }),
  check('task_model_scope', sql`(${table.model} is null or ${table.provider} <> 'deterministic') and (${table.reasoningEffort} is null or ${table.model} is not null)`),
  check('task_skill_snapshot_bound', sql`jsonb_typeof(${table.skills}) = 'array' and jsonb_array_length(${table.skills}) <= ${skillLimits.assignments}`),
  foreignKey({ columns: [table.ownerId, table.codingRepositoryId], foreignColumns: [codingRepositories.ownerId, codingRepositories.id], name: 'task_owned_coding_repository_fk' }),
  foreignKey({ columns: [table.ownerId, table.codingConsentId], foreignColumns: [codingRepositories.ownerId, codingRepositories.id], name: 'task_owned_coding_consent_fk' }),
  foreignKey({ columns: [table.ownerId, table.codingConsentAgentId], foreignColumns: [agents.ownerId, agents.id], name: 'task_owned_coding_consent_agent_fk' }),
  check('task_coding_boundary', sql`(${table.codingBudget} is null or ${table.codingRepositoryId} is not null) and ((${table.codingConsentId} is null) = (${table.codingConsentAgentId} is null)) and
    (${table.codingConsentId} is null or (${table.codingRepositoryId} is null and ${table.parentId} is null and ${table.scheduledFor} is null and ${table.conversationId} is null and ${table.maxChildren} > 0)) and
    (not ${table.includeRepositoryKnowledge} or ${table.codingBudget} is not null or ${table.codingConsentId} is not null) and
    (${table.codingRepositoryId} is null or (((${table.provider} = 'deterministic' and ${table.parentId} is null and ${table.projectId} is null) or ${table.codingBudget} is not null) and
      not ${table.includeKnowledge} and ${table.conversationId} is null and ${table.scheduledFor} is null and ${table.maxChildren} = 0 and ${table.catalogConnection} is null and ${table.reviewConnection} is null))`),
  check('task_coding_provider', sql`${table.codingRepositoryId} is null or ${table.provider} in ('deterministic', 'openai')`),
  uniqueIndex('task_one_active_coding_per_account').on(table.ownerId).where(sql`${table.codingRepositoryId} is not null and ${table.state} in ('queued','running','cancel_requested','retry_wait')`),
  foreignKey({ columns: [table.ownerId, table.parentId], foreignColumns: [table.ownerId, table.id], name: 'task_owned_parent_fk' }).onDelete('cascade'),
  foreignKey({ columns: [table.ownerId, table.conversationId], foreignColumns: [conversations.ownerId, conversations.id], name: 'task_owned_conversation_fk' }),
  check('task_knowledge_scope', sql`not ${table.includeKnowledge} or (${table.projectId} is not null and (${table.provider} <> 'deterministic' or ${table.maxChildren} > 0 or ${table.parentId} is not null))`),
  check('task_schedule_shape', sql`((${table.scheduledFor} is null) = (${table.scheduleZone} is null)) and (${table.scheduledFor} is null or ${table.parentId} is null) and (${table.state}::text <> 'scheduled' or (${table.scheduledFor} is not null and ${table.attemptCount} = 0))`),
  check('task_research_scope', sql`jsonb_typeof(${table.researchUrls}) = 'array' and jsonb_typeof(${table.researchLedger}) = 'array' and jsonb_array_length(${table.researchLedger}) <= jsonb_array_length(${table.researchUrls}) and jsonb_array_length(${table.researchUrls}) <= ${sql.raw(String(researchLimits.urls))} and
    (${table.researchUrls} = '[]'::jsonb or (${table.parentId} is null and ${table.codingRepositoryId} is null and ${table.codingConsentId} is null and ${table.conversationId} is null and ${table.scheduledFor} is null and not ${table.includeKnowledge} and ${table.maxChildren} = 0 and ${table.catalogConnection} is null and ${table.reviewConnection} is null))`),
  check('task_document_scope', sql`${table.documentFormat} is null or (${table.documentFormat} in ('pdf','docx','xlsx','pptx') and ${table.parentId} is null and ${table.codingRepositoryId} is null and ${table.scheduledFor} is null and ${table.maxChildren} = 0 and ${table.catalogConnection} is null and ${table.reviewConnection} is null)`),
  check('task_attachment_scope', sql`jsonb_typeof(${table.attachmentIds}) = 'array' and jsonb_array_length(${table.attachmentIds}) <= 3 and (${table.attachmentIds} = '[]'::jsonb or
    ((${table.projectId} is not null or ${table.conversationId} is not null) and ${table.parentId} is null and ${table.codingRepositoryId} is null and ${table.codingConsentId} is null and ${table.scheduledFor} is null and not ${table.searchWeb} and ${table.researchUrls} = '[]'::jsonb and ${table.maxChildren} = 0 and ${table.catalogConnection} is null and ${table.reviewConnection} is null))`),
  check('task_search_scope', sql`not ${table.searchWeb} or (${table.researchUrls} = '[]'::jsonb and ${table.parentId} is null and ${table.codingRepositoryId} is null and ${table.codingConsentId} is null and ${table.conversationId} is null and ${table.scheduledFor} is null and not ${table.includeKnowledge} and ${table.maxChildren} = 0 and ${table.catalogConnection} is null and ${table.reviewConnection} is null)`),
  index('task_scheduled_idx').on(table.availableAt, table.id).where(sql`${table.scheduledFor} is not null and ${table.attemptCount} = 0`),
  check('task_execution_limits', sql`${table.maxChildren} between 0 and ${sql.raw(String(executionLimits.children))} and ${table.toolLimit} between 1 and ${sql.raw(String(executionLimits.toolCalls))} and ${table.toolUses} between 0 and ${table.toolLimit}`),
  check('task_delegation_scope', sql`(${table.parentId} is null or (${table.parentId} <> ${table.id} and ${table.maxChildren} = 0 and ${table.conversationId} is null and ${table.deadlineAt} is not null)) and (not ${table.joining} or (${table.parentId} is null and ${table.maxChildren} > 0))`),
  uniqueIndex('task_one_child_per_agent_idx').on(table.parentId, table.agentId).where(sql`${table.parentId} is not null`),
  index('task_conversation_idx').on(table.conversationId, table.createdAt.desc()).where(sql`${table.conversationId} is not null`),
  index('task_tree_deadline_idx').on(table.deadlineAt).where(sql`${table.deadlineAt} is not null and ${table.parentId} is null`),
  index('task_owner_created_idx').on(table.ownerId, table.createdAt.desc(), table.id.desc()),
  index('task_project_created_idx').on(table.ownerId, table.projectId, table.createdAt.desc(), table.id.desc()).where(sql`${table.projectId} is not null`),
  index('task_available_idx').on(table.availableAt, table.createdAt, table.id).where(sql`${table.state} in ('queued', 'retry_wait')`),
  index('task_expired_idx').on(table.leaseUntil, table.id).where(sql`${table.state} in ('running', 'cancel_requested')`),
  check('task_objective_length', sql`char_length(${table.objective}) between 1 and ${sql.raw(String(limits.prompt))}`),
  check('task_attempt_bounds', sql`(${table.attemptCount} between 0 and ${sql.raw(String(maxTaskAttempts))}) and (
    (${table.state}::text in ('queued', 'awaiting_approval', 'scheduled') and ${table.attemptCount} < ${sql.raw(String(maxTaskAttempts))}) or
    (${table.state}::text = 'waiting_dependencies' and ${table.joining} and ${table.attemptCount} between 1 and ${sql.raw(String(maxTaskAttempts - 1))}) or
    (${table.state} = 'retry_wait' and ${table.attemptCount} between 1 and ${sql.raw(String(maxTaskAttempts - 1))}) or
    (${table.state} in ('running', 'cancel_requested', 'completed', 'failed') and ${table.attemptCount} > 0) or
    ${table.state} = 'cancelled'
  )`),
  check('task_state_timestamps', sql`(
    ((${table.state} in ('running', 'cancel_requested')) = (${table.leaseUntil} is not null)) and
    ((${table.state} in ('completed', 'failed', 'cancelled')) = (${table.finishedAt} is not null))
  )`),
]);

export const automations = pgTable('automation', {
  id: uuid('id').primaryKey().defaultRandom(),
  ownerId: text('owner_id').notNull().references(() => workspaces.ownerId, { onDelete: 'cascade' }),
  requestId: uuid('request_id').notNull(),
  signature: text('signature').notNull(),
  name: text('name').notNull(),
  agentId: uuid('agent_id').notNull(),
  projectId: uuid('project_id'),
  includeKnowledge: boolean('include_knowledge').notNull().default(false),
  researchUrls: jsonb('research_urls').$type<string[]>().notNull().default([]),
  objective: text('objective').notNull(),
  locale: locale('locale').notNull(),
  timeZone: text('time_zone').notNull(),
  rule: jsonb('rule').$type<AutomationRule>().notNull(),
  missed: jsonb('missed').$type<MissedPolicy>().notNull(),
  maxRuns: integer('max_runs').notNull(),
  maxChildren: integer('max_children').notNull(),
  toolLimit: integer('tool_limit').notNull(),
  emitted: integer('emitted').notNull().default(0),
  version: integer('version').notNull().default(1),
  enabled: boolean('enabled').notNull(),
  anchorAt: time('anchor_at').notNull(),
  nextAt: time('next_at'),
  cancelledAt: time('cancelled_at'),
}, (table) => [
  unique().on(table.ownerId, table.id),
  unique().on(table.ownerId, table.requestId),
  foreignKey({ columns: [table.ownerId, table.agentId], foreignColumns: [agents.ownerId, agents.id], name: 'automation_owned_agent_fk' }),
  foreignKey({ columns: [table.ownerId, table.projectId], foreignColumns: [projects.ownerId, projects.id], name: 'automation_owned_project_fk' }),
  check('automation_scope', sql`not ${table.includeKnowledge} or ${table.projectId} is not null`),
  check('automation_research_scope', sql`jsonb_typeof(${table.researchUrls}) = 'array' and jsonb_array_length(${table.researchUrls}) <= 3 and (${table.researchUrls} = '[]'::jsonb or (not ${table.includeKnowledge} and ${table.maxChildren} = 0 and ${table.maxRuns} <= ${sql.raw(String(automationLimits.researchRuns))} and ${table.missed} = '{"kind":"skip"}'::jsonb))`),
  check('automation_limits', sql`${table.maxRuns} between 1 and ${sql.raw(String(automationLimits.runs))} and ${table.emitted} between 0 and ${table.maxRuns} and ${table.toolLimit} between 1 and ${sql.raw(String(executionLimits.toolCalls))} and ${table.maxChildren} between 0 and ${sql.raw(String(executionLimits.children))}`),
  check('automation_active_cursor', sql`(${table.nextAt} is not null) = (${table.rule}->>'kind' <> 'event' and ${table.enabled} and ${table.cancelledAt} is null and ${table.emitted} < ${table.maxRuns}) and (${table.cancelledAt} is null or not ${table.enabled})`),
  index('automation_due_idx').on(table.nextAt, table.id).where(sql`${table.nextAt} is not null`),
]);

export const occurrenceOutcome = pgEnum('occurrence_outcome', occurrenceOutcomes);
export const automationOccurrences = pgTable('automation_occurrence', {
  id: uuid('id').primaryKey().defaultRandom(),
  ownerId: text('owner_id').notNull(),
  automationId: uuid('automation_id').notNull(),
  key: text('key').notNull(),
  dueAt: time('due_at'),
  createdAt: time('created_at').notNull().defaultNow(),
  taskId: uuid('task_id').unique(),
  outcome: occurrenceOutcome('outcome').notNull(),
}, (table) => [
  unique().on(table.automationId, table.key),
  foreignKey({ columns: [table.ownerId, table.automationId], foreignColumns: [automations.ownerId, automations.id], name: 'occurrence_owned_automation_fk' }).onDelete('cascade'),
  foreignKey({ columns: [table.ownerId, table.taskId], foreignColumns: [tasks.ownerId, tasks.id], name: 'occurrence_owned_task_fk' }).onDelete('cascade'),
  index('occurrence_recent_idx').on(table.automationId, table.createdAt.desc(), table.id),
  check('occurrence_task_shape', sql`(${table.taskId} is not null) = (${table.outcome} = 'enqueued')`),
]);

export const mcpTool = pgEnum('mcp_tool', controlledTools);
export const toolApproval = pgEnum('tool_approval', approvalStates);
export const mcpDiscovery = pgEnum('mcp_discovery', ['pending', 'ready', 'failed']);

export const mcpConnections = pgTable('mcp_connection', {
  id: uuid('id').primaryKey().defaultRandom(),
  ownerId: text('owner_id').notNull().references(() => workspaces.ownerId, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  enabled: boolean('enabled').notNull().default(true),
  tools: jsonb('tools').$type<ControlledTool[]>().notNull().default([]),
  discoverState: mcpDiscovery('discover_state').notNull().default('pending'),
  revision: integer('revision').notNull().default(1),
}, (table) => [unique().on(table.ownerId, table.id)]);

export const agentToolGrants = pgTable('agent_tool_grant', {
  ownerId: text('owner_id').notNull(),
  connectionId: uuid('connection_id').notNull(),
  agentId: uuid('agent_id').notNull(),
  tool: mcpTool('tool').notNull(),
}, (table) => [
  primaryKey({ columns: [table.agentId, table.connectionId, table.tool] }),
  foreignKey({ columns: [table.ownerId, table.connectionId], foreignColumns: [mcpConnections.ownerId, mcpConnections.id], name: 'grant_owned_connection_fk' }).onDelete('cascade'),
  foreignKey({ columns: [table.ownerId, table.agentId], foreignColumns: [agents.ownerId, agents.id], name: 'grant_owned_agent_fk' }).onDelete('cascade'),
]);

export const toolWork = pgTable('tool_work', {
  taskId: uuid('task_id').primaryKey(),
  ownerId: text('owner_id').notNull(),
  connectionId: uuid('connection_id').notNull(),
  tool: mcpTool('tool').notNull(),
  parameters: jsonb('parameters').$type<ToolArguments>().notNull(),
  fingerprint: text('fingerprint').notNull().unique(),
  state: toolApproval('state').notNull(),
  createdAt: time('created_at').notNull().defaultNow(),
  proposedByAttempt: integer('proposed_by_attempt'),
  expiresAt: time('expires_at'),
  decidedBy: text('decided_by'),
  decidedActorId: text('decided_actor_id'),
  decidedAt: time('decided_at'),
  executedAt: time('executed_at'),
  result: jsonb('result').$type<ToolOutput>(),
}, (table) => [
  foreignKey({ columns: [table.ownerId, table.taskId], foreignColumns: [tasks.ownerId, tasks.id], name: 'tool_work_owned_task_fk' }).onDelete('cascade'),
  foreignKey({ columns: [table.taskId, table.proposedByAttempt], foreignColumns: [taskAttempts.taskId, taskAttempts.number], name: 'tool_work_source_attempt_fk' }),
  foreignKey({ columns: [table.ownerId, table.connectionId], foreignColumns: [mcpConnections.ownerId, mcpConnections.id], name: 'tool_work_owned_connection_fk' }),
  index('tool_work_owner_idx').on(table.ownerId, table.createdAt.desc(), table.taskId.desc()),
  index('tool_work_pending_idx').on(table.expiresAt, table.taskId).where(sql`${table.state} = 'pending'`),
  check('tool_work_protection', sql`((${table.tool} = 'stage_review') = (${table.expiresAt} is not null)) and ((${table.tool} = 'read_catalog') = (${table.state} = 'not_required'))`),
  check('tool_work_decision', sql`((${table.state} in ('approved','rejected')) = (${table.decidedBy} is not null)) and (${table.decidedBy} is null or (${table.decidedAt} is not null and ${table.decidedBy} = ${table.ownerId}))`),
  check('tool_work_decision_actor', sql`${table.decidedActorId} is null or (${table.ownerId} ~ '^org_[a-f0-9-]{36}$' and ${table.decidedBy} is not null and ${table.decidedActorId} ~ '^[A-Za-z0-9_-]{1,128}$' and ${table.decidedActorId} !~ '^org_[a-f0-9-]{36}$')`),
  check('tool_work_result', sql`(${table.executedAt} is null) = (${table.result} is null)`),
]);

export const taskAttempts = pgTable('task_attempt', {
  selection:jsonb('selection').$type<import('@overdot/core').SelectionSummary>(),
  suggestion: jsonb('suggestion').$type<import('@overdot/core').Suggestion>(),
  recall: jsonb('recall').$type<{id:string;version:number;start:number;size:number}[]>(),
  taskId: uuid('task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' }),
  number: integer('number').notNull(),
  state: attemptState('state').notNull().default('running'),
  startedAt: time('started_at').notNull().defaultNow(),
  finishedAt: time('finished_at'),
  dispatchedAt: time('dispatched_at'),
  checkpointAt: time('checkpoint_at'),
  documentPages: jsonb('document_pages').$type<import('@overdot/core').DocumentPages[]>(),
  trialCalls: jsonb('trial_calls').$type<string[]>(),
  catalogResult: jsonb('catalog_result').$type<ToolOutput>(),
  codingActivity: jsonb('coding_activity').$type<CodingActivity[]>().notNull().default([]),
  codingResult: jsonb('coding_result').$type<CodingResult>(),
  codingEvidence: jsonb('coding_evidence').$type<CodingEvidence>(),
  codingChanges: jsonb('coding_changes').$type<{ path: string; text: string | null }[]>(),
  modelRequests: integer('model_requests').notNull().default(0),
  usage: jsonb('usage').$type<ModelUsage>(),
  reply: text('reply').notNull().default(''),
  wordCount: integer('word_count'),
  failure: taskFailure('failure'),
}, (table) => [
  primaryKey({ columns: [table.taskId, table.number] }),
  check('task_attempt_number', sql`${table.number} between 1 and ${sql.raw(String(maxTaskAttempts))}`),
  check('task_attempt_reply_length', sql`char_length(${table.reply}) <= ${sql.raw(String(limits.reply))}`),
  check('task_attempt_word_count', sql`${table.wordCount} >= 0`),
  check('task_attempt_model_requests', sql`${table.modelRequests} between 0 and ${sql.raw(String(executionLimits.requestsPerPhase))}`),
  check('task_attempt_checkpoint', sql`(
    (${table.checkpointAt} is null or (${table.dispatchedAt} is not null and length(btrim(${table.reply})) > 0)) and
    (${table.state} <> 'completed' or ${table.checkpointAt} is not null)
  )`),
  check('task_attempt_outcome', sql`(
    ((${table.state} = 'running') = (${table.finishedAt} is null)) and
    ((${table.state} in ('failed', 'interrupted')) = (${table.failure} is not null))
  )`),
]);

export const githubPublications = pgTable('github_publication', {
  id: uuid('id').primaryKey().defaultRandom(),
  ownerId: text('owner_id').notNull(),
  taskId: uuid('task_id').notNull(),
  connectionId: uuid('connection_id').notNull(),
  generation: integer('generation').notNull(),
  repositoryId: uuid('repository_id').notNull(),
  fingerprint: text('fingerprint').notNull(),
  parameters: jsonb('parameters').$type<PublicationParameters>().notNull(),
  state: text('state').$type<PublicationState>().notNull().default('pending'),
  receipt: jsonb('receipt').$type<PublicationReceipt>().notNull().default({}),
  createdAt: time('created_at').notNull().defaultNow(),
  expiresAt: time('expires_at').notNull(),
  decidedAt: time('decided_at'),
  decidedBy: text('decided_by'),
  startedAt: time('started_at'),
}, (table) => [
  foreignKey({ columns: [table.ownerId, table.taskId], foreignColumns: [tasks.ownerId, tasks.id], name: 'publication_owned_task_fk' }).onDelete('cascade'),
  foreignKey({ columns: [table.ownerId, table.connectionId], foreignColumns: [githubConnections.ownerId, githubConnections.id], name: 'publication_owned_connection_fk' }).onDelete('cascade'),
  foreignKey({ columns: [table.ownerId, table.repositoryId], foreignColumns: [codingRepositories.ownerId, codingRepositories.id], name: 'publication_owned_repository_fk' }).onDelete('cascade'),
  uniqueIndex('github_publication_active_task').on(table.taskId).where(sql`${table.state} not in ('superseded','rejected','expired','blocked')`),
  check('publication_owner_decision', sql`${table.decidedBy} is null or (${table.decidedBy} = ${table.ownerId} and ${table.decidedAt} is not null)`),
]);

export const codingRequests = pgTable('coding_model_request', {
  taskId: uuid('task_id').notNull(),
  attempt: integer('attempt').notNull(),
  sequence: integer('sequence').notNull(),
  reserved: integer('reserved').notNull(),
  usage: jsonb('usage').$type<ModelUsage>(),
  state: text('state').$type<'dispatched' | 'reported' | 'uncertain' | 'rejected'>().notNull(),
  startedAt: time('started_at').notNull(),
  finishedAt: time('finished_at'),
}, (table) => [
  primaryKey({ columns: [table.taskId, table.attempt, table.sequence] }),
  foreignKey({ columns: [table.taskId, table.attempt], foreignColumns: [taskAttempts.taskId, taskAttempts.number], name: 'coding_request_attempt_fk' }).onDelete('cascade'),
  check('coding_request_bounds', sql`${table.sequence} between 1 and 5 and ${table.reserved} > 0 and ${table.state} in ('dispatched','reported','uncertain','rejected')`),
]);

export const webSearches = pgTable('web_search', {
  id: uuid('id').primaryKey().defaultRandom(),
  ownerId: text('owner_id').notNull().references(() => workspaces.ownerId, { onDelete: 'cascade' }),
  taskId: uuid('task_id').unique(),
  turnId: uuid('turn_id').unique().references(() => turns.id, { onDelete: 'cascade' }),
  knowledgeId: uuid('knowledge_id').references(() => knowledgeEntries.id, { onDelete: 'set null' }),
  evidence: jsonb('evidence').$type<SearchEvidence>().notNull(),
  createdAt: time('created_at').notNull().defaultNow(),
}, (table) => [
  check('search_one_subject', sql`(${table.taskId} is null) <> (${table.turnId} is null)`),
  foreignKey({ columns: [table.ownerId, table.taskId], foreignColumns: [tasks.ownerId, tasks.id], name: 'search_owned_task_fk' }).onDelete('cascade'),
  index('web_search_recent_idx').on(table.createdAt),
]);

export const artifacts = pgTable('artifact', {
  uploadRequestId: uuid('upload_request_id'),
  id: uuid('id').primaryKey().defaultRandom(),
  uploaderId:text('uploader_id').references(()=>user.id,{onDelete:'set null'}),
  ownerId: text('owner_id').notNull().references(() => workspaces.ownerId, { onDelete: 'cascade' }),
  projectId: uuid('project_id'),
  conversationId: uuid('conversation_id'),
  taskId: uuid('task_id'),
  turnId: uuid('turn_id').references(() => turns.id, { onDelete: 'cascade' }),
  filename: text('filename').notNull(),
  format: text('format').$type<ArtifactFormat>().notNull(),
  origin: text('origin').$type<'upload' | 'generated'>().notNull(),
  state: text('state').$type<'staging' | 'ready' | 'removed'>().notNull().default('staging'),
  sha256: text('sha256').notNull(),
  bytes: integer('bytes').notNull(),
  provenance: jsonb('provenance').$type<DocumentCitation[]>().notNull().default([]),
  createdAt: time('created_at').notNull().defaultNow(),
  purgedAt: time('purged_at'),
}, (table) => [
  foreignKey({ columns: [table.ownerId, table.projectId], foreignColumns: [projects.ownerId, projects.id], name: 'artifact_owned_project_fk' }).onDelete('cascade'),
  foreignKey({ columns: [table.ownerId, table.conversationId], foreignColumns: [conversations.ownerId, conversations.id], name: 'artifact_owned_conversation_fk' }).onDelete('cascade'),
  foreignKey({ columns: [table.ownerId, table.taskId], foreignColumns: [tasks.ownerId, tasks.id], name: 'artifact_owned_task_fk' }).onDelete('cascade'),
  uniqueIndex('artifact_upload_request_idx').on(table.ownerId,table.uploadRequestId).where(sql`${table.uploadRequestId} is not null`),
  index('artifact_owner_idx').on(table.ownerId, table.createdAt.desc()),
  index('artifact_cleanup_idx').on(table.createdAt).where(sql`${table.purgedAt} is null`),
  uniqueIndex('artifact_task_output_idx').on(table.taskId, table.format).where(sql`${table.taskId} is not null and ${table.state} <> 'removed'`),
  uniqueIndex('artifact_turn_output_idx').on(table.turnId, table.format).where(sql`${table.turnId} is not null and ${table.state} <> 'removed'`),
  check('artifact_contract', sql`${table.sha256} ~ '^[0-9a-f]{64}$' and ${table.bytes} between 1 and ${sql.raw(String(artifactLimits.bytes))} and char_length(${table.filename}) between 3 and ${sql.raw(String(artifactLimits.name))} and ${table.format} in (${sql.raw(artifactFormats.map((format) => `'${format}'`).join(','))}) and ${table.state} in ('staging','ready','removed') and (${table.purgedAt} is null or ${table.state} = 'removed') and
    ((${table.origin} = 'upload' and ${table.taskId} is null and ${table.turnId} is null and (${table.projectId} is not null or ${table.conversationId} is not null)) or (${table.origin} = 'generated' and ${table.format} in ('pdf','docx','xlsx','pptx') and ((${table.taskId} is null) <> (${table.turnId} is null))))`),
]);

export const artifactPdf = pgTable('artifact_pdf', {
  artifactId:uuid('artifact_id').primaryKey().references(()=>artifacts.id,{onDelete:'cascade'}),
  pageCount:integer('page_count').notNull(),
  status:text('status').$type<'text'|'noText'>().notNull(),
  imagePages:integer('image_pages').notNull(),
},(table)=>[check('artifact_pdf_bounds',sql`${table.pageCount} between 1 and 32 and ${table.status} in ('text','noText') and ${table.imagePages} between 0 and ${table.pageCount}`)]);

export const artifactPdfPages = pgTable('artifact_pdf_page', {
  artifactId:uuid('artifact_id').notNull().references(()=>artifactPdf.artifactId,{onDelete:'cascade'}),
  number:integer('number').notNull(),
  text:text('text').notNull(),
  imageOnly:boolean('image_only').notNull(),
  ocrLanguage:text('ocr_language').$type<import('@overdot/core').Locale>(),
},(table)=>[primaryKey({columns:[table.artifactId,table.number]}), check('artifact_pdf_page_bounds',sql`${table.number} between 1 and 32 and char_length(${table.text}) <= 8000 and (not ${table.imageOnly} or ${table.text} = '')`),
  index('artifact_pdf_search_idx').using('gin',sql`to_tsvector('simple'::regconfig,${table.text})`),
]);

export const artifactExtraction = pgTable('artifact_extraction',{
  artifactId:uuid('artifact_id').primaryKey().references(()=>artifacts.id,{onDelete:'cascade'}),
  initiatorId:text('initiator_id').references(()=>user.id,{onDelete:'cascade'}),
  kind:text('kind').notNull(),language:text('language').notNull(),state:text('state').notNull().default('queued'),
  attempt:integer('attempt').notNull().default(0),dispatchedAt:time('dispatched_at'),requestedAt:time('requested_at').notNull().defaultNow(),leaseUntil:time('lease_until'),failure:text('failure'),
},(table)=>[index('artifact_extraction_queue_idx').on(table.state,table.requestedAt,table.artifactId).where(sql`${table.state} in ('queued','running')`)]);

export const artifactDeletion = pgTable('artifact_deletion', {
  id: uuid('id').primaryKey(),
  ownerId:text('owner_id'),
  requestedAt: time('requested_at').notNull().defaultNow(),
}, (table) => [index('artifact_deletion_age_idx').on(table.requestedAt)]);

export const artifactExtracts = pgTable('artifact_extract', {
  artifactId: uuid('artifact_id').primaryKey().references(() => artifacts.id, { onDelete: 'cascade' }),
  excerpt: text('excerpt').notNull(),
}, (table) => [check('artifact_extract_bound', sql`char_length(${table.excerpt}) between 1 and ${sql.raw(String(artifactLimits.preview))}`)]);

export const taskReports = pgTable('task_report', {
  id: uuid('id').primaryKey().defaultRandom(),
  ownerId: text('owner_id').notNull(),
  taskId: uuid('task_id').notNull(),
  attempt: integer('attempt').notNull(),
  format: text('format').$type<ReportFormat>().notNull(),
  sha256: text('sha256').notNull(),
  bytes: integer('bytes').notNull(),
  createdAt: time('created_at').notNull().defaultNow(),
}, (table) => [
  foreignKey({ columns: [table.ownerId, table.taskId], foreignColumns: [tasks.ownerId, tasks.id], name: 'task_report_owned_task_fk' }).onDelete('cascade'),
  foreignKey({ columns: [table.taskId, table.attempt], foreignColumns: [taskAttempts.taskId, taskAttempts.number], name: 'task_report_attempt_fk' }).onDelete('cascade'),
  unique().on(table.taskId, table.format), index('task_report_owner_idx').on(table.ownerId),
  check('task_report_shape', sql`${table.sha256} ~ '^[0-9a-f]{64}$' and ${table.bytes} between 1 and ${sql.raw(String(reportLimits.bytes))} and ${table.format} in (${sql.raw(reportFormats.map((format) => `'${format}'`).join(','))})`),
]);

export const reportObjects = pgTable('report_object', {
  id: uuid('id').primaryKey().references(() => taskReports.id, { onDelete: 'cascade' }),
  body: text('body').notNull(),
}, (table) => [check('report_object_bound', sql`octet_length(${table.body}) between 1 and ${sql.raw(String(reportLimits.bytes))}`)]);

export const taskEvents = pgTable('task_event', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  taskId: uuid('task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' }),
  kind: taskEventKind('kind').notNull(),
  attemptNumber: integer('attempt_number'),
  failure: taskFailure('failure'),
  createdAt: time('created_at').notNull().defaultNow(),
}, (table) => [
  index('task_event_timeline_idx').on(table.taskId, table.id),
  foreignKey({ columns: [table.taskId, table.attemptNumber], foreignColumns: [taskAttempts.taskId, taskAttempts.number], name: 'task_event_attempt_fk' }),
]);

export const communityHome = pgTable('community_home', {
  singleton: boolean('singleton').primaryKey().default(true),
  revision: integer('revision').notNull(),
  content: jsonb('content').$type<StoredHome>().notNull(),
});

export const passwordRecovery = pgTable('password_recovery', {
  userId: text('user_id').primaryKey().references(() => user.id, { onDelete: 'cascade' }),
  digest: text('digest').unique(),
  binding: text('binding'),
  expiresAt: time('expires_at'),
  failures: integer('failures').notNull().default(0),
  windowStart: time('window_start').notNull().defaultNow(),
});
