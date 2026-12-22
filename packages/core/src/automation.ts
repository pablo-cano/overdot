import { z } from 'zod';
import { executionLimits } from './collaboration';
import { idSchema, isTimeZone, localeSchema, projectScopeSchema, promptSchema, taskStates } from './contracts';
import { researchUrlsSchema } from './research';

export const automationLimits = { definitions: 16, runs: 100, researchRuns: 10, pending: 3, catchUp: 3, windowHours: 24, graceMinutes: 2, intervalMinutes: 15, oneTimeDays: 366 } as const;
const time = z.iso.time({ precision: -1 });
export const automationRuleSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('once'), date: z.iso.date(), time }),
  z.strictObject({ kind: z.literal('event') }),
  z.strictObject({ kind: z.literal('multi'), days: z.array(z.int().min(1).max(7)).min(1).max(7).refine(a=>new Set(a).size===a.length),time }),
  z.strictObject({ kind: z.literal('daily'), time }),
  z.strictObject({ kind: z.literal('weekdays'), time }),
  z.strictObject({ kind: z.literal('weekly'), day: z.int().min(1).max(7), time }),
  z.strictObject({ kind: z.literal('monthly'), day: z.int().min(1).max(31), time }),
  z.strictObject({ kind: z.literal('interval'), minutes: z.int().min(automationLimits.intervalMinutes).max(10_080) }),
]);
export const missedPolicySchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('skip'), until: z.iso.datetime().optional() }),
  z.strictObject({ kind: z.literal('catch_up'), limit: z.int().min(1).max(automationLimits.catchUp) }),
]);
export const automationFieldsSchema = z.strictObject({
  name: z.string().trim().min(1).max(80).refine((value) => !value.includes('\0')),
  agentId: idSchema, project: projectScopeSchema.nullable(), objective: promptSchema, researchUrls: researchUrlsSchema.optional(),
  timeZone: z.string().refine(isTimeZone), rule: automationRuleSchema, missed: missedPolicySchema,
  maxRuns: z.int().min(1).max(automationLimits.runs), toolLimit: z.int().min(1).max(executionLimits.toolCalls),
  maxChildren: z.int().min(0).max(executionLimits.children), enabled: z.boolean(),
});
export const createAutomationSchema = z.strictObject({ requestId: idSchema, values: automationFieldsSchema, expectedFirst: z.iso.datetime().optional() });
export const automationSnapshotSchema = automationFieldsSchema.extend({
  id: idSchema, version: z.int().positive(), nextAt: z.iso.datetime().nullable(),
  cancelledAt: z.iso.datetime().nullable(), emitted: z.int().nonnegative(), locale: localeSchema,
});
export const automationActionSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('edit'), version: z.int32().positive(), values: automationFieldsSchema }),
  z.strictObject({ action: z.literal('toggle'), version: z.int32().positive(), enabled: z.boolean() }),
  z.strictObject({ action: z.literal('remove'), version: z.int32().positive() }),
  z.strictObject({ action: z.literal('run'), requestId: idSchema }),
]);
export const occurrenceOutcomes = ['enqueued', 'missed', 'blocked', 'busy'] as const;
export const occurrenceSchema = z.object({
  id: idSchema, automationId: idSchema, dueAt: z.iso.datetime().nullable(), createdAt: z.iso.datetime(),
  taskId: idSchema.nullable(), taskState: z.enum(taskStates).nullable(), outcome: z.enum(occurrenceOutcomes),
});
export type AutomationRule = z.infer<typeof automationRuleSchema>;
export type MissedPolicy = z.infer<typeof missedPolicySchema>;
export type AutomationFields = z.infer<typeof automationFieldsSchema>;
export function validResearchAutomation({ researchUrls, project, missed, maxRuns, maxChildren }: AutomationFields) {
  return !researchUrls || (!project?.includeKnowledge && missed.kind === 'skip' && !missed.until && maxRuns <= automationLimits.researchRuns && maxChildren === 0);
}

export type AutomationAction = z.infer<typeof automationActionSchema>;
export type AutomationSnapshot = z.infer<typeof automationSnapshotSchema>;
export type Occurrence = z.infer<typeof occurrenceSchema>;
