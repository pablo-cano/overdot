import { z } from 'zod';
import { codingSourcePath } from './coding-identities';
import { generationProviders } from './models';

const identity = { agentId: z.uuid(), previous: z.uuid().nullable() };
export const projectAccessSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('remove'), agentId: z.uuid(), previous: z.uuid() }),
  z.strictObject({
    ...identity,
    action: z.literal('assign'),
    provider: z.enum(generationProviders),
    repositoryId: z.uuid(),
    paths: z
      .array(codingSourcePath)
      .min(1)
      .max(4)
      .refine((paths) => new Set(paths).size === paths.length),
  }),
]);
export type ProjectAccessInput = z.infer<typeof projectAccessSchema>;
export type ProjectPin = { id: string; name: string; branch: string; revision: string; paths: string[] };
export type ProjectGrant = {
  agentId: string;
  repositoryId: string;
  previous: string;
  provider: string;
  name: string;
  revision: string;
  paths: string[];
};
