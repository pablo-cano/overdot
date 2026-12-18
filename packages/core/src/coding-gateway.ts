import { z } from 'zod';
import { codingCommit, codingSourcePath, codingUuid } from './coding-identities';
import { openAIReasoningEfforts, reasoningEfforts } from './models';
import { usageSchema } from './collaboration';
import { digestSchema, imageIdentity } from './repository-trust';

export const gatewayLimits = { requests: 5, inputBytes: 24000, tokens: 96000, output: 1200, durationMs: 35000, responseBytes: 64000, toolCalls: 8, snapshotBytes: 32000 } as const;
export const scriptedCodingModel = 'overdot-coding-fixture';
export const gatewayTool = z.enum(['read', 'edit', 'write', 'bash']);
export const liveProbeCaps = { requests: 5, inputReservation: 20000, outputPerRequest: 780, totalOutput: 4000, durationMs: 125000 } as const;
const id = z.string().regex(/^[A-Za-z0-9_-]{1,160}$/u);
const text = z.string().max(12000);
const inputText = z.strictObject({ type: z.literal('input_text'), text });
const outputText = z.strictObject({ type: z.literal('output_text'), text, annotations: z.array(z.never()).max(0).optional() });
const input = z.union([
  z.strictObject({ role: z.enum(['developer', 'system', 'user']), type: z.literal('message').optional(), content: z.union([text, z.array(inputText).max(16)]) }),
  z.strictObject({ role: z.literal('assistant'), type: z.literal('message'), id: id.optional(), phase: z.enum(['commentary','final_answer']).optional(), status: z.literal('completed').optional(), content: z.array(outputText).max(16) }),
  z.strictObject({ type: z.literal('function_call'), id: id.optional(), call_id: id, name: gatewayTool, status: z.literal('completed').optional(), arguments: z.string().max(8000) }),
  z.strictObject({ type: z.literal('function_call_output'), call_id: id, output: z.union([text, z.array(inputText).max(16)]) }),
  z.strictObject({ type: z.literal('reasoning'), id, encrypted_content: z.string().max(10000), summary: z.array(z.strictObject({ type: z.literal('summary_text'), text })).max(8), status: z.literal('completed').optional() }),
]);
const tool = z.strictObject({ type: z.literal('function'), name: gatewayTool, description: z.string().max(3200).optional(), parameters: z.record(z.string(), z.json()), strict: z.boolean().nullable().optional() });
export const codingModelRequest = z.strictObject({ model: z.string().max(120), stream: z.literal(true), store: z.literal(false).optional(), input: z.array(input).min(1).max(48),
  tools: z.array(tool).max(4).optional(), max_output_tokens: z.int().positive().optional(), tool_choice: z.literal('auto').optional(),
  prompt_cache_key: z.string().max(160).optional(), parallel_tool_calls: z.literal(false).optional(),
  reasoning: z.strictObject({ effort: z.enum(openAIReasoningEfforts), summary: z.enum(['auto','concise','detailed']).optional() }).optional(),
  include: z.tuple([z.literal('reasoning.encrypted_content')]).optional(),
});
export const codingReferenceSchema = z.strictObject({ agentId: codingUuid, repositoryId: codingUuid, revision: codingCommit, includeRepositoryKnowledge: z.boolean() });
export const repositoryKnowledgeSchema = z.strictObject({ repositoryId: codingUuid, text: z.string().trim().max(800).refine((value) => !value.includes('\0')) });
export const codingProfileSchema = z.strictObject({ agentId: codingUuid, repositoryId: codingUuid, requests: z.int().min(1).max(gatewayLimits.requests),
  tokenBudget: z.int().min(4096).max(gatewayLimits.tokens), outputTokens: z.int().min(128).max(gatewayLimits.output), requireVerification: z.boolean(),
});
export const codingBudgetSchema = codingProfileSchema.pick({ requests: true, tokenBudget: true, outputTokens: true, requireVerification: true });
export const codingGatewayDescriptor = codingBudgetSchema.extend({ model: z.string(), effort: z.enum(reasoningEfforts).nullable(), recipe: z.enum(['addition', 'normalization']).optional() });
export const gatewayInput = z.strictObject({ type: z.literal('model'), sequence: z.int().min(1).max(gatewayLimits.requests), request: z.json() });
export const gatewayOutput = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('model_chunk'), sequence: z.int(), data: z.string().max(gatewayLimits.responseBytes * 2) }),
  z.strictObject({ type: z.literal('model_end'), sequence: z.int(), status: z.enum(['complete','denied','unavailable','rate_limited','uncertain']) }),
]);
export const candidateFileSchema = z.strictObject({ path: codingSourcePath, text: z.string().max(16000).refine((value) => !value.includes('\0')).nullable() });
export const codingEvidenceSchema = z.strictObject({ outcome: z.enum(['passed','failed']), plan: z.enum(['addition-v1', 'repository-v1']), policySha256: digestSchema, candidateSha256: digestSchema, artifactSha256: digestSchema,
  baseline: codingCommit, environment: imageIdentity, checks: z.int().min(1).max(12), passed: z.int().min(0).max(12),
}).refine((value) => value.passed <= value.checks && (value.outcome === 'passed') === (value.passed === value.checks) && (value.plan !== 'addition-v1' || value.checks === 4));
export const gatewayResultSchema = z.strictObject({ runtime: z.literal('pi-gateway'), diff: z.string().max(12000), changedFiles: z.array(codingSourcePath).max(12),
  candidateSha256: z.hash('sha256'), tools: z.array(gatewayTool).max(gatewayLimits.toolCalls), testOutput: z.string().max(1800), verified: z.literal(false),
});
export const codingRequestMeter = z.object({ attempt: z.int().positive(), sequence: z.int().positive(), reserved: z.int().positive(), usage: usageSchema.nullable(), state: z.enum(['dispatched','reported','uncertain','rejected']),
  startedAt: z.iso.datetime(), finishedAt: z.iso.datetime().nullable(),
});
export type CodingEvidence = z.infer<typeof codingEvidenceSchema>;
export type CodingBudget = z.infer<typeof codingBudgetSchema>;
export type CodingProfile = z.infer<typeof codingProfileSchema>;
export type CodingGatewayDescriptor = z.infer<typeof codingGatewayDescriptor>;
export type CodingModelRequest = z.infer<typeof codingModelRequest>;
export type GatewayOutput = z.infer<typeof gatewayOutput>;
export type CodingReference = z.infer<typeof codingReferenceSchema>;
