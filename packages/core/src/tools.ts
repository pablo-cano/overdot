import { z } from 'zod';

export const controlledTools = ['read_catalog', 'stage_review'] as const;
export const controlledToolSchema = z.enum(controlledTools);
export type ControlledTool = z.infer<typeof controlledToolSchema>;
export const toolTranslationKeys = { read_catalog: 'readCatalog', stage_review: 'stageReview' } as const satisfies Record<ControlledTool, string>;
export const approvalStates = ['not_required', 'pending', 'approved', 'rejected', 'expired', 'cancelled'] as const;
export const approvalStateSchema = z.enum(approvalStates);
export const toolCodes = ['ALPHA', 'BETA'] as const;
export const toolArgumentsSchema = z.strictObject({ code: z.enum(toolCodes) });
export type ToolArguments = z.infer<typeof toolArgumentsSchema>;
export const toolOutputSchema = z.strictObject({ code: z.enum(toolCodes), reference: z.number().int().nullable() });
export type ToolOutput = z.infer<typeof toolOutputSchema>;
export const protectedTool = (tool: ControlledTool) => tool === 'stage_review';

export function connectionOffersTool(connection: { enabled: boolean; discoverState: string; tools: readonly ControlledTool[] }, tool: ControlledTool) {
  return connection.enabled && connection.discoverState === 'ready' && connection.tools.includes(tool);
}

export function preferredToolConnection(connections: readonly { id: string }[]) {
  return connections.reduce<string | null>((prior, { id }) => prior === null || id < prior ? id : prior, null);
}
const connectionFields = { name: z.string().trim().min(1).max(64).refine((value) => !value.includes('\0')) };
export const integrationActionSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('create'), ...connectionFields }),
  z.strictObject({ action: z.literal('policy'), id: z.uuid(), ...connectionFields, enabled: z.boolean(), tools: z.array(controlledToolSchema).max(2) }),
  z.strictObject({ action: z.literal('discover'), id: z.uuid() }),
  z.strictObject({ action: z.literal('assign'), id: z.uuid(), agentId: z.uuid(), tool: controlledToolSchema, allowed: z.boolean() }),
]);
export type IntegrationAction = z.infer<typeof integrationActionSchema>;
export const toolJobSchema = z.strictObject({ requestId: z.uuid(), agentId: z.uuid(), connectionId: z.uuid(), tool: controlledToolSchema, parameters: toolArgumentsSchema });
export type ToolJobRequest = z.infer<typeof toolJobSchema>;
export const approvalDecisionSchema = z.strictObject({ fingerprint: z.string().regex(/^[a-f0-9]{64}$/u), decision: z.enum(['approve', 'reject']) });
export const toolWorkSchema = z.object({
  tool: controlledToolSchema, parameters: toolArgumentsSchema, fingerprint: z.string(), state: approvalStateSchema,
  createdAt: z.iso.datetime(), proposedByAttempt: z.number().int().positive().nullable(),
  expiresAt: z.iso.datetime().nullable(), decidedAt: z.iso.datetime().nullable(), decidedBy: z.string().nullable(),
  executedAt: z.iso.datetime().nullable(), result: toolOutputSchema.nullable(),
});
export type ToolWorkSnapshot = z.infer<typeof toolWorkSchema>;