import { createHash, createPublicKey, verify } from 'node:crypto';
import type { Octokit } from '@octokit/rest';
import { governedAuthority, governedCustodyReceipt, governedEvidenceRecord, governedLimits, governedTarget, type GitHubCheck, type GitHubRepository, type GovernedAuthority, type GovernedTarget } from '@overdot/core/trust';
import { coordinates, readChecks, type GitHubClient } from './github-client';

export async function readWorkflowProvenance(api: Octokit, repository: GitHubRepository, runId: number) {
  const location = coordinates(repository);
  const [run, artifacts] = await Promise.all([
    api.rest.actions.getWorkflowRun({ ...location, run_id: runId }),
    api.rest.actions.listWorkflowRunArtifacts({ ...location, run_id: runId, per_page: 24 }),
  ]);
  if (run.data.repository.id !== repository.id || run.data.id !== runId) return null;
  return { repositoryId: repository.id, id: run.data.id, revision: run.data.head_sha, suiteId: run.data.check_suite_id, attempt: run.data.run_attempt, event: run.data.event, status: run.data.status, conclusion: run.data.conclusion,
    artifacts: artifacts.data.artifacts.slice(0, 24).map(({ id, name, digest, expired, size_in_bytes }) => ({ id, name, digest: digest ?? null, expired, size: size_in_bytes })),
  };
}

type Run = NonNullable<Awaited<ReturnType<typeof readWorkflowProvenance>>>;
export type CustodyBytes = Record<keyof typeof governedLimits, Buffer>;
const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const sameNames = (first: string[], second: string[]) => JSON.stringify([...first].sort()) === JSON.stringify([...second].sort());
const object = (bytes: Buffer) => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as unknown;

export function governedEvidence(policy: GovernedAuthority, target: GovernedTarget, run: Run, checks: GitHubCheck[], bytes: CustodyBytes) {
  if ((Object.keys(governedLimits) as (keyof CustodyBytes)[]).some((part) => !bytes[part].length || bytes[part].length > governedLimits[part]) || bytes.signature.length !== governedLimits.signature) return null;
  try {
    const authority = governedAuthority.parse(policy);
    const expected = governedTarget.parse(target);
    const key = createPublicKey(authority.publicKey);
    if (key.asymmetricKeyType !== 'ed25519' || !verify(null, bytes.receipt, key, bytes.signature)) return null;
    const trusted = governedCustodyReceipt.parse(object(bytes.receipt));
    const record = governedEvidenceRecord.parse(object(bytes.record));
    const check = checks.find(({ id }) => id === trusted.checkId);
    const artifact = run.artifacts.find(({ id }) => id === trusted.artifactId);
    const fields = ['repositoryId','baseline','planSha256','environment','authorityRepositoryId','authorityRevision','workflow','appId','checkName','artifactName'] as const;
    if (fields.some((field) => authority[field] !== trusted[field]) || !sameNames(trusted.checks, authority.checks) || !sameNames(record.checks.map(({ id }) => id), authority.checks) ||
      trusted.candidate !== expected.candidate || trusted.event !== expected.event || trusted.workflowRunId !== expected.runId ||
      trusted.recordSha256 !== digest(bytes.record) || trusted.artifactSha256 !== digest(bytes.archive) ||
      record.candidate !== trusted.candidate || record.planSha256 !== trusted.planSha256 || record.environment !== trusted.environment ||
      run.repositoryId !== trusted.repositoryId || run.id !== trusted.workflowRunId || run.attempt !== trusted.runAttempt || run.revision !== trusted.candidate ||
      run.suiteId !== trusted.suiteId || run.status !== 'completed' || run.conclusion !== 'success' || run.event !== trusted.event ||
      check?.name !== trusted.checkName || check.status !== 'completed' || check.conclusion !== 'success' || check.revision !== trusted.candidate || check.appId !== trusted.appId || check.suiteId !== trusted.suiteId ||
      artifact?.name !== trusted.artifactName || artifact.expired !== false || artifact.size !== bytes.archive.length || artifact.digest !== `sha256:${trusted.artifactSha256}`) return null;
    return trusted;
  } catch { return null; }
}

export async function collectGovernedEvidence(client: GitHubClient, installationId: number, repository: GitHubRepository, authority: GovernedAuthority, target: GovernedTarget, bytes: CustodyBytes, signal: AbortSignal) {
  if (repository.id !== authority.repositoryId) return null;
  return client.use(installationId, [repository.id], 'governance', async (api) => {
    const [run, checks] = await Promise.all([readWorkflowProvenance(api, repository, target.runId), readChecks(api, repository, target.candidate)]);
    return run ? governedEvidence(authority, target, run, checks, bytes) : null;
  }, signal);
}
