import { z } from 'zod';

import { codingCommit, codingUuid } from './coding-identities';
import { repositoryFiles, reviewPolicySchema } from './repository-trust';
import { candidateFileSchema, codingEvidenceSchema, codingGatewayDescriptor, gatewayInput, gatewayLimits, gatewayResultSchema, gatewayTool } from './coding-gateway';
export * from './coding-identities';
export * from './coding-gateway';

const text = (size: number) => z.string().trim().min(1).max(size).refine((value) => !value.includes('\0'));
const verificationPlan = z.enum(['addition-v1', 'repository-v1']).nullable();
const repositoryKnowledge = z.string().max(800);
export const registerCodingSchema = z.strictObject({ ownerId: text(128), id: codingUuid, name: text(80), revision: codingCommit, branch: text(100).nullable(), protectedPlan: verificationPlan.optional(), generic: z.boolean().optional(), policy: reviewPolicySchema.optional() });
export const codingTaskInput = z.strictObject({ repositoryId: codingUuid, requestId: codingUuid, objective: text(4000), agentId: codingUuid.optional(), includeRepositoryKnowledge: z.boolean().optional() });
export const codingTool = z.enum(['read', 'edit', 'bash']);
export const codingActivity = z.enum(['ready', 'read', 'edit', 'write', 'bash']);
export const codingRepositorySchema = z.object({ id: codingUuid, name: text(80), revision: codingCommit, branch: text(100).nullable(), protectedPlan: verificationPlan.optional(), generic: z.boolean().optional(), knowledge: repositoryKnowledge.optional(), kind: z.enum(['local', 'github']).optional(), enabled: z.boolean().optional() });
const boundary = z.strictObject({ type: z.literal('boundary'), nonRoot: z.literal(true), capabilitiesDropped: z.literal(true), noNewPrivileges: z.literal(true), noPublishedNetwork: z.literal(true), noSecret: z.literal(true), noHostFiles: z.literal(true), limitsApplied: z.literal(true) });
export const sandboxFrame = z.discriminatedUnion('type', [boundary,
  z.strictObject({ type: z.literal('tool'), name: gatewayTool }),
  gatewayInput,
  z.strictObject({ type: z.literal('candidate'), files: z.array(candidateFileSchema).max(12), testOutput: z.string().max(1800) }),
  z.strictObject({ type: z.literal('text'), delta: z.string().max(200) }),
  z.strictObject({ type: z.literal('result'), tools: z.array(codingTool).length(3), calls: z.literal(4), candidate: z.string().max(8000), testOutput: z.string().max(1800), finalText: z.string().max(500) }),
]);
export const fixtureResultSchema = z.strictObject({ runtime: z.literal('pi-fixture'), modelRequests: z.literal(0), tools: z.tuple([z.literal('read'), z.literal('edit'), z.literal('bash')]),
  diff: z.string().min(1).max(8000), testOutput: z.string().max(1800), changedFile: z.literal('math.mjs'), verified: z.literal(false),
});
export const codingResultSchema = z.union([fixtureResultSchema, gatewayResultSchema]);
export const codingJobSchema = z.strictObject({ id: codingUuid, ownerId: text(128), repositoryId: codingUuid, revision: codingCommit, objective: text(4000), knowledge: z.string().max(1200).optional(),
  gateway: codingGatewayDescriptor.optional(), plan: verificationPlan.optional(), policy: reviewPolicySchema.nullable().optional(), files: repositoryFiles.optional(), toolLimit: z.int().min(1).max(gatewayLimits.toolCalls).optional(),
});
export const codingEventSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('event'), action: codingActivity }),
  z.strictObject({ type: z.literal('result'), result: codingResultSchema, evidence: codingEvidenceSchema.optional(), changes: z.array(candidateFileSchema).max(12).optional() }),
  gatewayInput,
  z.strictObject({ type: z.literal('failed') }),
]);
export type CodingActivity = z.infer<typeof codingActivity>;
export type CodingResult = z.infer<typeof codingResultSchema>;
export type CodingTaskInput = z.infer<typeof codingTaskInput>;
export type CodingRegistration = z.infer<typeof registerCodingSchema>;

export async function* boundedLines(source: AsyncIterable<Uint8Array | string>, limit: number) {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let pending = '';
  let bytes = 0;
  for await (const chunk of source) {
    bytes += typeof chunk === 'string' ? new TextEncoder().encode(chunk).byteLength : chunk.byteLength;
    if (bytes > limit) throw new Error('Protocol bounds exceeded.');
    pending += typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true });
    let cursor = pending.indexOf('\n');
    while (cursor !== -1) {
      yield pending.slice(0, cursor);
      pending = pending.slice(cursor + 1);
      cursor = pending.indexOf('\n');
    }
  }
  if (pending + decoder.decode()) throw new Error('Unterminated protocol record.');
}
