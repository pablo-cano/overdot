import { z } from 'zod';
import type { Provider } from './models';

export const executionLimits = { depth: 1, children: 4, collaborators: 12, toolCalls: 8, requestsPerPhase: 2, outputTokensPerRequest: 1800, treeMinutes: 15, contextPerResult: 1000 } as const;

export const collaborationSchema = z.strictObject({
  acceptDelegation: z.boolean(),
  knowledgeAccess: z.boolean(),
  maxChildren: z.number().int().min(0).max(executionLimits.children),
  toolLimit: z.number().int().min(1).max(executionLimits.toolCalls),
  collaborators: z.array(z.uuid()).max(executionLimits.collaborators).refine((ids) => new Set(ids).size === ids.length),
});
export type Collaboration = z.infer<typeof collaborationSchema>;

const assignmentSchema = z.strictObject({
  agentId: z.uuid(),
  objective: z.string().trim().min(1).max(1000).refine((value) => !value.includes('\0')),
  includeKnowledge: z.boolean(),
});
export const delegationSchema = z.strictObject({ assignments: z.array(assignmentSchema).min(1).max(executionLimits.children) });
export type Delegation = z.infer<typeof delegationSchema>;
export type Collaborator = { id: string; name: string | null; description: string; knowledgeAccess: boolean; provider: Provider; coding?: { revision: string; mode: 'fixture' | 'live' } };
export const codingOutcomeSchema = z.strictObject({ candidate: z.enum(['available', 'none']), protectedOutcome: z.enum(['passed', 'failed', 'not_run']), changedFiles: z.int().min(0).max(12) });
export type CodingOutcome = z.infer<typeof codingOutcomeSchema>;

export type DelegatedResult = { id: string; agentName: string | null; state: 'completed' | 'failed' | 'cancelled'; objective: string; result: string | null; failure: string | null;
  coding?: CodingOutcome;
};

export const usageSchema = z.strictObject({
  calls: z.int().nonnegative().optional(),
  inputTokens: z.number().int().nonnegative().nullable(),
  outputTokens: z.number().int().nonnegative().nullable(),
  reasoningTokens: z.number().int().nonnegative().nullable(),
  cachedInputTokens: z.number().int().nonnegative().nullable(),
});
export type ModelUsage = z.infer<typeof usageSchema>;

export const defaultTaskCapacity = { global: 10, local: 4, account: 5, agent: 2, parent: 2, openai: 2 } as const;
export type TaskCapacity = { [K in keyof typeof defaultTaskCapacity]: number };
