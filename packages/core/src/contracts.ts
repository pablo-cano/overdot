import {condition} from './conditions';
export * from './conditions';
export * from "./device";
export * from "./v1";
import {archiveBlueprint,saveBlueprint,useBlueprint} from "./blueprint";
export * from "./blueprint";
export * from "./model-advice";
export * from "./field-review";
export * from './context-graph';
export * from './atlas';
import { atlasDefinition, atlasInput } from './atlas';
import { isTimeZone } from './locales';
export * from './portal';
import { z } from 'zod';
import { attachmentIds, documentFormatSchema, documentPagesSchema } from './artifacts';
import { codingActivity, codingEvidenceSchema, codingReferenceSchema, codingRepositorySchema, codingRequestMeter, codingResultSchema, gatewayLimits } from './coding';
export { receipt, metered, usageSummary } from './receipts';
import { codingOutcomeSchema, executionLimits, usageSchema } from './collaboration';
import { generationProviders, providers, reasoningEfforts, type Provider } from './models';
import { researchLimits, researchSourceSchema, researchUrlsSchema, searchEvidenceSchema } from './research';
import { realtimeModelSchema } from './realtime';
import { toolOutputSchema, toolWorkSchema } from './tools';
export * from './collaboration';
export * from './models';
export * from './research';
export * from './artifacts';
export * from './organizations';
export * from './platform';
export * from './media';
export * from './realtime';
export * from './operations';
export * from './skills';
import { skillDefinitionSchema } from './skills';
export * from './tools';

export * from './project-access';
export * from './locales';
export * from './runtime-text';
export const turnStates = ['queued', 'running', 'completed', 'failed'] as const;
export const taskFailures = ['interrupted', 'execution_error', 'model_unavailable', 'deadline', 'output_limit', 'empty_output', 'provider_authentication', 'provider_billing', 'provider_rate_limit', 'provider_unavailable', 'provider_rejected', 'provider_error', 'tool_unavailable', 'delegation_denied', 'execution_budget', 'no_progress'] as const;
const failure = z.enum(taskFailures).nullable();
const modelId = z.string().regex(/^[a-z0-9][a-z0-9._-]{0,119}$/u);
export const limits = { name: 60, instructions: 3000, prompt: 4000, reply: 12000 } as const;

export const providerSchema = z.enum(providers);
export const idSchema = z.uuid();
const safeText = (limit: number) => z.string().trim().max(limit).refine((value) => !value.includes('\0'));
export const promptSchema = safeText(limits.prompt).refine((value) => value.length > 0);
export const createAgentSchema = z.strictObject({
  name: safeText(limits.name).refine((value) => value.length > 0),
  instructions: safeText(limits.instructions),
  description: safeText(300).optional(),
  provider: providerSchema,
  model: modelId.optional(),
  reasoningEffort: z.enum(reasoningEfforts).optional(),
});
export const flowAction=z.discriminatedUnion('action',[
 archiveBlueprint,saveBlueprint,useBlueprint,
 z.strictObject({action:z.literal('reviewSkill'),id:idSchema,previous:idSchema,agent:idSchema,revision:z.int().positive(),skill:skillDefinitionSchema.nullable()}),
 z.strictObject({action:z.literal('parallel'),id:idSchema,objective:safeText(2000).refine(v=>!!v),project:idSchema.optional(),
    branches:z.array(z.strictObject({agent:idSchema,role:safeText(1000).refine(v=>!!v)})).min(2).max(4)}),
 z.strictObject({action:z.literal('closeGroup'),incomplete:z.literal(true).optional(),id:idSchema,review:safeText(1200).refine(v=>!!v)}),
 z.strictObject({action:z.literal('signals'),id:idSchema,enabled:z.boolean(),threshold:z.int().min(2).max(5).optional()}),
 z.strictObject({action:z.literal('atlas'),id:idSchema,previous:idSchema.nullable(),definition:atlasDefinition.optional(),input:atlasInput,recipe:idSchema.optional(),confirmed:z.literal(true)}),
 z.strictObject({action:z.literal('removeAtlas'),id:idSchema}),
 z.strictObject({action:z.literal('compare'),skillControl:z.literal(true).optional(),id:idSchema,agent:idSchema,other:idSchema,objective:promptSchema,expected:safeText(160).refine(Boolean)}),
 z.strictObject({action:z.literal('restoreAgent'),id:idSchema,revision:z.int().positive(),current:z.int().positive()}),
 z.strictObject({action:z.literal('improve'),id:idSchema,task:idSchema,current:z.int().positive(),instructions:promptSchema.refine(s=>s.length<=limits.instructions)}),
 z.strictObject({action:z.literal('dryRun'),id:idSchema,agent:idSchema,draft:createAgentSchema,objective:promptSchema}),
 z.strictObject({action:z.literal('batch'),id:idSchema,agent:idSchema,objective:promptSchema,urls:z.array(researchUrlsSchema.element).min(1).max(25).refine(a=>a.length===new Set(a).size)}),
 z.strictObject({action:z.literal('retry'),id:idSchema,task:idSchema}),
 z.strictObject({action:z.literal('recover'),id:idSchema,task:idSchema,revision:z.int().nonnegative(),objective:promptSchema}),
 z.strictObject({action:z.literal('fork'),id:idSchema,original:idSchema,revision:z.int().nonnegative(),step:z.int().min(2).max(8),objective:promptSchema,input:safeText(1200).optional(),confirm:z.literal(true)}),
 z.strictObject({action:z.literal('chain'),quorum:z.union([z.literal(1),z.literal(2)]).optional(),includeKnowledge:z.boolean().optional(),reviewId:idSchema.optional(),id:idSchema,agent:idSchema,conversationId:idSchema.optional(),requestCap:z.int().min(1).max(48).optional(),steps:z.array(z.strictObject({prompt:promptSchema,alternative:promptSchema.optional(),executor:idSchema.optional(),source:z.int().min(1).max(7).optional(),independent:z.boolean().optional(),expect:safeText(120).optional(),condition:condition.optional(),when:safeText(120).optional(),otherwise:promptSchema.optional(),review:z.boolean()})).min(2).max(8)}),
 z.strictObject({action:z.literal('supervise'),id:idSchema,task:idSchema,revision:z.int().nonnegative(),held:z.boolean(),direction:safeText(limits.prompt)}),
 z.strictObject({action:z.literal('escalate'),id:idSchema,revision:z.int().nonnegative()}),
 z.strictObject({action:z.literal('decision'),id:idSchema,task:idSchema,revision:z.int().nonnegative(),approve:z.boolean()})
]);
export type FlowAction=z.infer<typeof flowAction>;
export const projectScopeSchema = z.strictObject({ projectId: idSchema, includeKnowledge: z.boolean() });
export const createConversationSchema = z.strictObject({ withoutMemory:z.boolean().optional(), requestId: idSchema.optional(), agentId: idSchema, prompt: promptSchema, project: projectScopeSchema.optional(), searchWeb: z.boolean().optional(), attachmentIds: attachmentIds.optional(), documentFormat: documentFormatSchema.optional() }).refine((value) => !value.searchWeb || !value.attachmentIds?.length);
export const createTurnSchema = z.strictObject({ withoutMemory:z.boolean().optional(), id: idSchema, prompt: promptSchema, searchWeb: z.boolean().optional(), attachmentIds: attachmentIds.optional(), documentFormat: documentFormatSchema.optional() }).refine((value) => !value.searchWeb || !value.attachmentIds?.length);
export const recallSchema=z.array(z.object({
  status:z.enum(['current','changed','unavailable','rule']),project:z.string().optional(),id:z.string().optional(),version:z.int().positive().optional(),
  title:z.string().optional(),excerpt:z.string().optional(),latest:z.int().optional(),now:z.string().nullish()
})).nullish();
export const turnSnapshotSchema = z.object({
  requestModel:z.string().nullish(),
  withoutMemory:z.boolean().optional(),
  documentPages:z.array(documentPagesSchema).max(3).nullish(),
  recall: recallSchema,
  id: idSchema,
  prompt: z.string(),
  state: z.enum(turnStates),
  reply: z.string(),
  wordCount: z.number().int().nonnegative().nullable(),
  failure,
  modelRequests: z.int().min(0).max(executionLimits.requestsPerPhase).optional(),
  usage: usageSchema.nullable().optional(),
  search: searchEvidenceSchema.nullable().optional(),
  stopped: z.boolean().optional(),
  attachmentIds: attachmentIds.optional(),
  voiceModel: realtimeModelSchema.nullable().optional(),
  finishedAt: z.iso.datetime().nullable().optional(),
  createdAt: z.iso.datetime(),
});
export const apiErrorSchema = z.enum(['trialUnavailable','unreadableDocument','unauthenticated', 'forbidden', 'notFound', 'invalid', 'busy', 'idempotencyConflict', 'revisionConflict', 'providerUnavailable', 'unexpected']);

export type TurnSnapshot = z.infer<typeof turnSnapshotSchema>;
export type ApiError = z.infer<typeof apiErrorSchema>;

export function isActive(state: TurnSnapshot['state']): boolean {
  return state === 'queued' || state === 'running';
}


export const taskStates = ['queued', 'running', 'retry_wait', 'cancel_requested', 'completed', 'failed', 'cancelled', 'awaiting_approval', 'waiting_dependencies', 'scheduled'] as const;
export const attemptStates = ['running', 'completed', 'failed', 'interrupted', 'cancelled', 'suspended'] as const;
export const taskEventKinds = ['queued', 'started', 'retry_scheduled', 'cancel_requested', 'cancelled', 'checkpoint_saved', 'completed', 'failed', 'approval_requested', 'approval_granted', 'approval_rejected', 'approval_expired', 'delegated', 'waiting_dependencies', 'dependencies_ready', 'execution_expired', 'scheduled'] as const;
export const maxTaskAttempts = 3;

export const scheduleDays = 21;
export const scheduleSchema = z.strictObject({ runAt: z.iso.datetime({ precision: 3 }), timeZone: z.string().refine(isTimeZone) });
export const createTaskSchema = z.strictObject({ combine:z.literal(true).optional(), connectorPin:z.strictObject({id:idSchema,revision:z.int32().positive(),extras:z.array(z.strictObject({id:idSchema,revision:z.int32().positive()})).min(1).max(3).optional()}).refine(v=>new Set([v.id,...(v.extras??[]).map(x=>x.id)]).size===(v.extras?.length??0)+1).optional(), learn:z.boolean().optional(), navigation:z.enum(['temporary','remember']).optional(), requestId: idSchema, agentId: idSchema, objective: promptSchema, project: projectScopeSchema.optional(), conversationId: idSchema.optional(), schedule: scheduleSchema.optional(), coding: codingReferenceSchema.optional(), researchUrls: researchUrlsSchema.optional(), searchWeb: z.boolean().optional(), documentFormat: documentFormatSchema.optional(), attachmentIds: attachmentIds.optional() }).refine((value) => (!value.navigation || (value.researchUrls?.length===1 && !value.documentFormat)) && (!value.learn|| (value.project&&!value.coding&&!value.researchUrls&&!value.searchWeb&&!value.schedule&&!value.conversationId)) && (!value.documentFormat || !(value.schedule || value.coding)) && !(value.searchWeb && value.researchUrls) && (!(value.researchUrls || value.searchWeb) || !(value.schedule || value.coding || value.conversationId || value.project?.includeKnowledge)) &&
  (!value.connectorPin||value.combine) && (!value.combine||!!(value.project&&value.researchUrls?.length&&!value.navigation&&(value.attachmentIds?.length||value.connectorPin))) &&
  (!value.attachmentIds?.length || (!!(value.project || value.conversationId) && !((value.researchUrls&&!value.combine) || value.searchWeb || value.schedule || value.coding))));
export const taskConfirmationSchema = z.object({ id: idSchema, state: z.enum(taskStates) });
const attemptNumber = z.number().int().min(1).max(maxTaskAttempts);
const date = z.iso.datetime();

export const taskSummarySchema = taskConfirmationSchema.extend({
  title: z.string(),
  agentName: z.string().nullable(),
  provider: providerSchema,
  createdAt: date,
  scheduledFor: date.nullable(),
  scheduleZone: z.string().nullable(),
  attemptCount: z.number().int().min(0).max(maxTaskAttempts),
});

const attemptSnapshotSchema = z.object({
  number: attemptNumber,
  state: z.enum(attemptStates),
  startedAt: date,
  finishedAt: date.nullable(),
  dispatchedAt: date.nullable(),
  checkpointAt: date.nullable(),
  documentPages: z.array(documentPagesSchema).max(3).nullish(),
  catalogResult: toolOutputSchema.nullable(),
  recall: recallSchema,
  modelRequests: z.number().int().min(0).max(executionLimits.requestsPerPhase),
  usage: usageSchema.nullable(),
  codingActivity: z.array(codingActivity).max(gatewayLimits.toolCalls + 1),
  codingResult: codingResultSchema.nullable(),
  codingEvidence: codingEvidenceSchema.nullable(),
  reply: z.string(),
  wordCount: z.number().int().nonnegative().nullable(),
  failure,
});

const taskEventSchema = z.object({
  id: z.number().int().positive(),
  kind: z.enum(taskEventKinds),
  attemptNumber: attemptNumber.nullable(),
  failure,
  createdAt: date,
});

export const taskSnapshotSchema = taskSummarySchema.extend({
  learn:z.boolean().optional(),navigation:z.enum(['temporary','remember']).nullish(),
  objective: z.string(),
  model: modelId.nullable(),
  reasoningEffort: z.enum(reasoningEfforts).nullable(),
  project: projectScopeSchema.nullable(),
  availableAt: date,
  finishedAt: date.nullable(),
  attempts: z.array(attemptSnapshotSchema).max(maxTaskAttempts),
  events: z.array(taskEventSchema),
  workflow: z.array(z.object({
    revision: z.int().nonnegative(), step: z.int().positive(), createdAt: date,
    kind: z.enum(['assigned','held','resumed','edited','review','approved','rejected','handoff','recovered','blocked','done','failed','stopped']),
    result: z.enum(['checked','recorded','failed','loop','mismatch']).nullable(),
    source: idSchema.nullable(), next: idSchema.nullable(), reviewer: z.boolean(),
  })).max(64).optional(),
  toolWork: toolWorkSchema.nullable(),
  codingRepository: codingRepositorySchema.nullable(),
  codingMode: z.enum(['fixture', 'gateway']).nullable(),
  codingConsent: codingReferenceSchema.nullable(),
  codingRequests: z.array(codingRequestMeter).max(gatewayLimits.requests),
  research: z.array(researchSourceSchema).max(researchLimits.urls).default([]),
  search: searchEvidenceSchema.nullable().optional(),
  parentId: idSchema.nullable(),
  conversationId: idSchema.nullable(),
  deadlineAt: date.nullable(),
  toolUses: z.number().int().nonnegative(),
  toolLimit: z.number().int().positive(),
  children: z.array(taskSummarySchema.extend({ finishedAt: date.nullable(), coding: codingOutcomeSchema.nullable() })).max(executionLimits.children),
});

export type TaskState = (typeof taskStates)[number];
export const boardLane = {
  queued: 'pending', scheduled: 'pending', running: 'active',
  awaiting_approval: 'waiting', waiting_dependencies: 'waiting', retry_wait: 'waiting', cancel_requested: 'waiting',
  completed: 'completed', failed: 'failed', cancelled: 'cancelled',
} as const satisfies Record<TaskState, string>;
export type BoardLane = (typeof boardLane)[TaskState];
export const boardLanes: BoardLane[] = ['pending', 'active', 'waiting', 'completed', 'failed', 'cancelled'];
export const statesInLane = (lane: BoardLane) => taskStates.filter(state => boardLane[state] === lane);

export type TaskFailure = (typeof taskFailures)[number];
export type TaskSummary = z.infer<typeof taskSummarySchema>;
export type TaskSnapshot = z.infer<typeof taskSnapshotSchema>;

export function isTaskActive(state: TaskState): boolean {
  return isTaskCancellable(state) || state === 'cancel_requested';
}

export function isTaskCancellable(state: TaskState): boolean {
  return state === 'queued' || state === 'running' || state === 'retry_wait' || state === 'awaiting_approval' || state === 'waiting_dependencies' || state === 'scheduled';
}

export const projectLimits = {
  name: 80, objective: 1600, knowledgeTitle: 100, knowledgeBody: 4000, knowledgeSource: 300, search: 160,
} as const;
export const knowledgeKinds = ['memory', 'decision', 'document'] as const;
export const projectFieldsSchema = z.strictObject({
  name: safeText(projectLimits.name).refine(Boolean),
  objective: safeText(projectLimits.objective),
});
export const knowledgeFieldsSchema = z.strictObject({
  kind: z.enum(knowledgeKinds),
  title: safeText(projectLimits.knowledgeTitle).refine(Boolean),
  body: safeText(projectLimits.knowledgeBody).refine(Boolean),
  source: safeText(projectLimits.knowledgeSource).refine(Boolean),
});
export const knowledgeVersionSchema = z.int32().positive();
export const updateKnowledgeSchema = knowledgeFieldsSchema.extend({ version: knowledgeVersionSchema });
export const deleteKnowledgeSchema = z.strictObject({ version: knowledgeVersionSchema });
export const knowledgeSearchSchema = safeText(projectLimits.search);
export const resourceIdSchema = z.object({ id: idSchema });
const researchKnowledgeTarget={ lane:z.enum(['task','turn']),id:idSchema };
export const researchReviewRequest=z.discriminatedUnion('action',[
  z.strictObject({...researchKnowledgeTarget,action:z.literal('preview')}),
  z.strictObject({...researchKnowledgeTarget,action:z.literal('save'),digest:z.hash('sha256')}),
]);
export const researchReviewResult=z.discriminatedUnion('state',[
  z.strictObject({state:z.literal('draft'),title:z.string().max(projectLimits.knowledgeTitle),body:z.string().max(projectLimits.knowledgeBody),digest:z.hash('sha256')}),
  z.strictObject({state:z.literal('saved'),id:idSchema,projectId:idSchema}),
]);
export const modelPreferenceSchema = z.strictObject({ provider: providerSchema, model: modelId.optional(), reasoningEffort: z.enum(reasoningEfforts).optional() });

export const modelConnectionStates = ['unchecked', 'ready', 'noCredential', 'authentication', 'rateLimited', 'unavailable'] as const;
export type ModelConnectionState = (typeof modelConnectionStates)[number];
const catalogId = z.string().regex(/^[a-zA-Z0-9._:-]{1,140}$/u);
export const generationProviderSchema = z.enum(generationProviders);
const providerTarget = generationProviderSchema.optional();
export const modelAdminActionSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('refresh'), providerId: providerTarget }),
  z.strictObject({ action: z.literal('provider'), providerId: providerTarget, enabled: z.boolean() }),
  z.strictObject({ action: z.literal('model'), providerId: providerTarget, id: catalogId, enabled: z.boolean(), efforts: z.array(z.enum(reasoningEfforts)).max(7), isDefault: z.boolean() }),
  z.strictObject({ action: z.literal('grant'), providerId: providerTarget, accountId: z.string().min(1).max(128), id: catalogId, allowed: z.boolean() }),
]);
export type ModelAdminAction = z.infer<typeof modelAdminActionSchema>;

export type ProjectScope = z.infer<typeof projectScopeSchema>;
export type ProjectFields = z.infer<typeof projectFieldsSchema>;
export type KnowledgeFields = z.infer<typeof knowledgeFieldsSchema>;
export type KnowledgeEntry = KnowledgeFields & { id: string; version: number; createdAt: string; updatedAt: string };
export type KnowledgeReference = Omit<KnowledgeFields, 'body'> & { id: string; version: number; excerpt: string };

export function effectiveProvider(preference: Provider, allowed: readonly Provider[]): Provider {
  return allowed.includes(preference) ? preference : 'deterministic';
}
export * from './studio';
export * from './learning';
export * from './marketplace';
export * from './practice';
export * from './studio-tools';
export * from './live';
export * from './workflows';
export * from './verification';
export { parseTrial } from './trial';
export * from './api-builder';

export const orderAction=z.discriminatedUnion('action',[
  z.strictObject({action:z.literal('list')}),
  z.strictObject({action:z.literal('set'),id:idSchema,revision:z.int().nonnegative(),move:z.enum(['up','down','high','normal','low','reset'])})
]);
export const orderPanel=z.object({rows:z.array(z.object({
  id:idSchema,title:z.string(),priority:z.number(),revision:z.number(),ready:z.boolean(),aged:z.boolean(),coding:z.boolean(),state:z.enum(taskStates)
}))});
export type OrderAction=z.infer<typeof orderAction>;
export type OrderPanel=z.infer<typeof orderPanel>;

export const requestBudget=z.strictObject({
  id:idSchema,scope:z.enum(['agent','project']),revision:z.int().nonnegative(),
  limit:z.int().min(0).max(1000000).nullable(),used:z.int().nonnegative(),reset:z.boolean(),
});
export const budgetStatus=z.strictObject({agentId:idSchema,projectId:idSchema.optional()});
export const budgetRow=requestBudget.omit({reset:true}).extend({name:z.string().nullable()});
export type RequestBudget=z.infer<typeof requestBudget>;
export type BudgetRow=z.infer<typeof budgetRow>;

export const parallelPanel=z.object({more:z.boolean(),groups:z.array(z.object({
  id:idSchema,objective:z.string(),incomplete:z.boolean(),review:z.string().nullable(),items:z.array(z.object({
    id:idSchema,name:z.string().nullable(),state:z.enum(taskStates),role:z.string(),result:z.string().nullable(),
  })),
}))});
export type ParallelPanel=z.infer<typeof parallelPanel>;

export const taskPolicy = z.strictObject({
  scope:z.enum(['workspace','agent','project','task','workflow','blueprint','application']),
  reserved:z.int().nonnegative().optional(),
  target:z.union([z.literal('workspace'),z.uuid()]),
  revision:z.int().nonnegative(),
  limits:z.strictObject({
    quorum:z.union([z.literal(1),z.literal(2)]).optional(),
    inputTokens:z.int().positive().max(100000000).optional(),
    outputTokens:z.int().positive().max(100000000).optional(),
    routing:z.strictObject({
      mode:z.enum(['manual','speed','quality','balanced','cost']),
      candidate:modelId.optional(),currentRate:z.number().nonnegative().max(1000000).optional(),
      candidateRate:z.number().nonnegative().max(1000000).optional()
    }).refine(r=>r.mode==='manual'||!!r.candidate).optional(),
    sharedRequests:z.int().min(0).max(100000000).optional(),
    recoveries:z.int().min(0).max(2).optional(),
    voteMinutes:z.int().positive().max(43200).optional(),
    requests:z.int().min(0).max(1000).optional(),
    minutes:z.int().min(1).max(1440).optional(),
    retries:z.int().min(0).max(8).optional(),
    children:z.int().min(0).max(4).optional(),
    tools:z.int().min(1).max(8).optional(),
    slots:z.int().min(1).max(128).optional(),
    tokens:z.int().positive().max(100000000).optional(),
    cents:z.int().positive().max(10000000).optional(),
    rate:z.number().positive().max(1000000).optional()
  }).refine(v=>!!v.rate===!!v.cents)
});
export type TaskPolicy=z.infer<typeof taskPolicy>;

export * from './progress-signal';

export * from './factory';
