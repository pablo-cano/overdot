import { z } from 'zod';

export const skillLimits = { name: 60, instructions: 2000, assignments: 6, catalog: 64 } as const;

const skillText = (limit: number) => z.string().trim().min(1).max(limit).refine((value) => !value.includes('\0'));
const revision = z.int().positive().max(2147483647);
const version = z.int().nonnegative().max(2147483647);

export const skillDefinitionSchema = z.strictObject({ name: skillText(skillLimits.name), instructions: skillText(skillLimits.instructions) });
export const reviseSkillSchema = skillDefinitionSchema.extend({ expectedRevision: revision });
const skillPinSchema = z.strictObject({ skillId: z.uuid(), revision });
export const skillRevisionSchema = skillDefinitionSchema.extend(skillPinSchema.shape);
export const skillAssignmentSchema = skillPinSchema.extend({ enabled: z.boolean() });
export const saveSkillAssignmentsSchema = z.strictObject({
  expectedVersion: version,
  assignments: z.array(skillAssignmentSchema).max(skillLimits.assignments)
    .refine((items) => new Set(items.map(({ skillId }) => skillId.toLowerCase())).size === items.length),
});
export const skillAssignmentsReceiptSchema = z.strictObject({ version });

export type SkillRevision = z.infer<typeof skillRevisionSchema>;
export type SkillAssignment = z.infer<typeof skillAssignmentSchema> & SkillRevision;
