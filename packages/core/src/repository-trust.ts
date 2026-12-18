import { z } from 'zod';
import { codingCommit, codingSourcePath, codingUuid } from './coding-identities';

export const digestSchema = z.hash('sha256');
export const imageIdentity = z.string().regex(/^sha256:[a-f0-9]{64}$/u);
export const githubId = z.int().positive();
export const githubSha = z.string().regex(/^[a-f0-9]{40}$/u);
export const branchName = z.string().min(1).max(100).regex(/^[A-Za-z0-9][A-Za-z0-9._/-]*$/u).refine((value) => !value.includes('..') && value.split('/').every((part) => !!part && !part.startsWith('.') && !part.endsWith('.') && !part.endsWith('.lock')));
const text = (size: number) => z.string().trim().min(1).max(size).refine((value) => !value.includes('\0'));
const scalar = z.union([z.number(), z.string().max(400), z.boolean(), z.null()]);
export const reviewPolicySchema = z.strictObject({ baseline: codingCommit, environment: imageIdentity,
  title: text(80), recipe: z.enum(['addition', 'normalization']).optional(), module: codingSourcePath,
  entry: z.string().regex(/^[a-zA-Z][a-zA-Z0-9]{0,40}$/u), arity: z.int().min(1).max(2),
  protectedPaths: z.array(codingSourcePath).min(1).max(24).refine((paths) => new Set(paths).size === paths.length),
  checks: z.array(z.strictObject({ name: text(60), input: z.array(scalar).min(1).max(2), expected: scalar })).min(1).max(12),
}).refine((policy) => policy.checks.every(({ input }) => input.length === policy.arity) && new Set(policy.checks.map(({ name }) => name)).size === policy.checks.length);
export type ReviewPolicy = z.infer<typeof reviewPolicySchema>;

export const protectedPath = (path: string, policy?: ReviewPolicy | null) => {
  const value = path.toLowerCase();
  return value.split('/').some((part) => part === '.pi' || part === '.github' || part === 'verification.test.mjs' || part.startsWith('eslint.config.') || part === 'tests') ||
    !!policy?.protectedPaths.some((entry) => value === entry.toLowerCase() || value.startsWith(`${entry.toLowerCase()}/`));
};

export const repositoryFiles = z.array(z.strictObject({ path: codingSourcePath, text: z.string().max(260000).refine((value) => !value.includes('\0')) })).min(1).max(100)
  .refine((files) => new Set(files.map(({ path }) => path)).size === files.length);
export type RepositoryFiles = z.infer<typeof repositoryFiles>;
export const githubRepositorySchema = z.strictObject({ id: githubId, owner: z.string().regex(/^[a-zA-Z0-9-]{1,39}$/u), name: z.string().regex(/^[A-Za-z0-9_.-]{1,100}$/u), defaultBranch: branchName, private: z.boolean() });
export const githubSourceSchema = z.strictObject({ repository: githubRepositorySchema, branch: branchName, tree: githubSha });
export const githubBranchSchema = z.strictObject({ branch: branchName, revision: githubSha });
export type GitHubRepository = z.infer<typeof githubRepositorySchema>;
export type GitHubSource = z.infer<typeof githubSourceSchema>;

export const githubAppIdentity = z.strictObject({ id: githubId, slug: z.string().regex(/^[a-z0-9][a-z0-9-]{0,99}$/u), name: text(100) });
export const githubInstallation = z.strictObject({ id: githubId, account: text(100), selectedReadOnly: z.boolean() });
export const githubAppInventory = z.strictObject({ app: githubAppIdentity, installations: z.array(githubInstallation).max(40) });
export const githubInstallationPreview = z.strictObject({ installationId: githubId, repositories: z.array(githubRepositorySchema).max(100) });
export const githubOnboardingStates = ['unchecked', 'queued', 'working', 'ready', 'noCredential', 'authentication', 'scopeDenied', 'rateLimited', 'unavailable'] as const;
export const githubAdminAction = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('test') }),
  z.strictObject({ action: z.literal('preview'), installationId: githubId }),
  z.strictObject({ action: z.literal('assign'), ownerId: text(128), installationId: githubId, version: z.int().positive(), repositoryIds: z.array(githubId).min(1).max(24).refine((ids) => ids.length === new Set(ids).size) }),
  z.strictObject({ action: z.literal('revoke'), ownerId: text(128) }),
]);
export type GitHubAdminAction = z.infer<typeof githubAdminAction>;
export type GitHubAppInventory = z.infer<typeof githubAppInventory>;
export type GitHubInstallationPreview = z.infer<typeof githubInstallationPreview>;
export type GitHubOnboardingState = (typeof githubOnboardingStates)[number];
export const githubConnectionInput = z.strictObject({ ownerId: text(128), installationId: githubId, repositoryIds: z.array(githubId).min(1).max(24).refine((ids) => new Set(ids).size === ids.length) });
export const githubRequestSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('refresh') }),
  z.strictObject({ action: z.literal('grant'), repositoryId: githubId, allowed: z.boolean() }),
  z.strictObject({ action: z.literal('disconnect') }),
  z.strictObject({ action: z.literal('branches'), repositoryId: githubId }),
  z.strictObject({ action: z.literal('commits'), repositoryId: githubId, branch: branchName }),
  z.strictObject({ action: z.literal('pin'), repositoryId: githubId, branch: branchName, revision: githubSha }),
  z.strictObject({ action: z.literal('checks'), repositoryId: githubId, revision: githubSha }),
]);
export type GitHubRequest = z.infer<typeof githubRequestSchema>;
export const githubCheckSchema = z.strictObject({ id: githubId, appId: githubId.nullable(), suiteId: githubId.nullable(), name: text(120), revision: githubSha, status: text(30), conclusion: text(40).nullable() });
export type GitHubCheck = z.infer<typeof githubCheckSchema>;
const authorityWorkflow = z.string().regex(/^\.github\/workflows\/[A-Za-z0-9._-]{1,100}\.ya?ml$/u);
const governedChecks = z.array(text(80)).min(1).max(32).refine((values) => new Set(values).size === values.length);
export const governedEvent = z.enum(['pull_request', 'merge_group']);
const governedPolicy = {
  repositoryId: githubId, baseline: githubSha, planSha256: digestSchema, environment: imageIdentity,
  authorityRepositoryId: githubId, authorityRevision: githubSha, workflow: authorityWorkflow, appId: githubId,
  checkName: text(120), artifactName: text(120), checks: governedChecks,
};
export const governedAuthority = z.strictObject({ ...governedPolicy, publicKey: text(2048) });
export const governedCustodyReceipt = z.strictObject({ version: z.literal(1), ...governedPolicy, candidate: githubSha, event: governedEvent,
  suiteId: githubId, checkId: githubId, workflowRunId: githubId, runAttempt: githubId, artifactId: githubId, artifactSha256: digestSchema,
  recordSha256: digestSchema, outcome: z.literal('VERIFIED'),
});
export const governedEvidenceRecord = z.strictObject({ version: z.literal(1), candidate: githubSha, planSha256: digestSchema, environment: imageIdentity,
  checks: z.array(z.strictObject({ id: text(80), outcome: z.literal('passed') })).min(1).max(32),
});
export const governedTarget = z.strictObject({ candidate: githubSha, runId: githubId, event: governedEvent });
export const governedLimits = { receipt: 12_000, record: 128_000, archive: 2_000_000, signature: 64 } as const;
const encodedEvidence = (limit: number) => z.string().min(1).max(4 * Math.ceil(limit / 3)).regex(/^[A-Za-z0-9+/]+={0,2}$/u);
export const governedReview = z.strictObject({ ownerId: text(128), repositoryId: githubId, authority: governedAuthority, target: governedTarget });
export const governedInput = z.strictObject({ receipt: encodedEvidence(governedLimits.receipt), record: encodedEvidence(governedLimits.record), archive: encodedEvidence(governedLimits.archive), signature: encodedEvidence(governedLimits.signature) });
export type GovernedAuthority = z.infer<typeof governedAuthority>;
export type GovernedTarget = z.infer<typeof governedTarget>;
export type GovernedReceipt = z.infer<typeof governedCustodyReceipt>;
export const githubJobResult = z.object({ repositories: z.array(githubRepositorySchema).optional(), branches: z.array(githubBranchSchema).optional(), revisions: z.array(githubSha).optional(), repositoryId: codingUuid.optional(), checks: z.array(githubCheckSchema).optional() });
export type GitHubJobResult = z.infer<typeof githubJobResult>;

export const proposalInput = z.strictObject({ taskId: codingUuid, branch: branchName.refine((value) => value.startsWith('overdot/')), title: text(120), body: z.string().max(2000).refine((value) => !value.includes('\0')) });
export const publicationDecision = z.strictObject({ fingerprint: digestSchema, approve: z.boolean() });
export type ProposalInput = z.infer<typeof proposalInput>;
export type PublicationParameters = { source: GitHubSource; base: string; artifact: string; candidate: string; policy: string; evidence: string; changedFiles: string[]; branch: string; title: string; body: string };
export const publicationStates = ['pending', 'approved', 'rejected', 'superseded', 'expired', 'publishing', 'published', 'blocked', 'uncertain'] as const;
export type PublicationState = (typeof publicationStates)[number];
export type PublicationReceipt = { commit?: string; refAttempted?: boolean; pullAttempted?: boolean; pull?: number; checks?: GitHubCheck[] };

export const repositoryReferenceKinds = ['architecture', 'requirements', 'decision', 'tests', 'defect', 'pending'] as const;
export const repoReferenceSchema = z.strictObject({ kind: z.enum(repositoryReferenceKinds), source: text(100), text: text(520) });
export const repoReferencesSchema = z.strictObject({ repositoryId: codingUuid, records: z.array(repoReferenceSchema).max(10) });
export type RepoReference = z.infer<typeof repoReferenceSchema>;
