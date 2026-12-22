import { candidateFingerprint, fingerprint, sha256 } from '@overdot/core/digest';
import { codingEvidenceSchema } from '@overdot/core/coding';
import { protectedPath, proposalInput, type ProposalInput, type PublicationParameters, type PublicationReceipt, type PublicationState } from '@overdot/core/trust';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { checkApprovalBinding } from './approval-boundary';
import type { Database } from './database';
import { codingRepositories, githubConnections, githubPublications, taskAttempts, tasks } from './schema';
import { attemptIdentity, wallTime, type TaskTransaction } from './task-storage';

type Publication = typeof githubPublications.$inferSelect;
const exact = (ownerId: string, id: string) => and(eq(githubPublications.ownerId, ownerId), eq(githubPublications.id, id));
const approvalFingerprint = (ownerId: string, taskId: string, connectionId: string, generation: number, parameters: PublicationParameters) =>
  fingerprint('overdot-github-publication-v1', { ownerId, taskId, connectionId, generation, parameters });

async function candidateFor(tx: TaskTransaction, ownerId: string, taskId: string) {
  const [task] = await tx.select({ attempt: tasks.attemptCount, repositoryId: tasks.codingRepositoryId }).from(tasks)
    .where(and(eq(tasks.ownerId, ownerId), eq(tasks.id, taskId), eq(tasks.state, 'completed'))).for('share');
  if (!task?.repositoryId) return null;
  const ownRepo = and(eq(codingRepositories.ownerId, ownerId), eq(codingRepositories.id, task.repositoryId), eq(codingRepositories.enabled, true));
  const [locator] = await tx.select({ connection: codingRepositories.githubConnectionId }).from(codingRepositories).where(ownRepo);
  if (!locator?.connection) return null;
  const [connection] = await tx.select().from(githubConnections).where(and(eq(githubConnections.ownerId, ownerId), eq(githubConnections.id, locator.connection), eq(githubConnections.enabled, true), eq(githubConnections.status, 'ready'))).for('share');
  if (!connection) return null;
  const [repo] = await tx.select().from(codingRepositories).where(ownRepo).for('share');
  if (!repo?.githubSource || !repo.policy || !repo.snapshot || repo.githubConnectionId !== connection.id || !connection.granted.includes(repo.githubSource.repository.id)) return null;
  const [attempt] = await tx.select().from(taskAttempts).where(and(attemptIdentity(taskId, task.attempt), eq(taskAttempts.state, 'completed')));
  const result = attempt?.codingResult;
  const evidence = codingEvidenceSchema.safeParse(attempt?.codingEvidence).data;
  const changes = attempt?.codingChanges;
  if (!result || result.runtime !== 'pi-gateway' || !result.diff || !changes?.length || !evidence || evidence.outcome !== 'passed' || evidence.plan !== 'repository-v1' ||
    evidence.baseline !== repo.revision || evidence.environment !== repo.policy.environment || evidence.policySha256 !== fingerprint('overdot-repository-plan-v1', repo.policy) ||
    evidence.artifactSha256 !== sha256(result.diff) || evidence.candidateSha256 !== result.candidateSha256 || result.candidateSha256 !== candidateFingerprint(repo.revision, changes) ||
    changes.some(({ path }) => protectedPath(path, repo.policy)) || changes.length !== new Set(changes.map(({ path }) => path)).size ||
    JSON.stringify([...result.changedFiles].sort()) !== JSON.stringify(changes.map(({ path }) => path).sort())) return null;
  return { repo, source: repo.githubSource, connection, changes, evidence, candidate: result.candidateSha256 };
}

function parametersFor(candidate: NonNullable<Awaited<ReturnType<typeof candidateFor>>>, request: Pick<ProposalInput, 'branch' | 'title' | 'body'>): PublicationParameters {
  const { branch, title, body } = request;
  return { branch, title, body, source: candidate.source, base: candidate.repo.revision, artifact: candidate.evidence.artifactSha256, candidate: candidate.candidate,
    policy: candidate.evidence.policySha256, evidence: fingerprint('overdot-local-evidence-v1', candidate.evidence), changedFiles: candidate.changes.map(({ path }) => path).sort(),
  };
}

async function recheck(tx: TaskTransaction, proposal: Publication) {
  const candidate = await candidateFor(tx, proposal.ownerId, proposal.taskId);
  if (!candidate || candidate.connection.id !== proposal.connectionId || candidate.connection.generation !== proposal.generation || candidate.repo.id !== proposal.repositoryId) return null;
  const expected = approvalFingerprint(proposal.ownerId, proposal.taskId, proposal.connectionId, proposal.generation, parametersFor(candidate, proposal.parameters));
  return expected === proposal.fingerprint && expected === approvalFingerprint(proposal.ownerId, proposal.taskId, proposal.connectionId, proposal.generation, proposal.parameters) ? candidate : null;
}

export function publicationRepository(db: Database, ownerId: string) {
  return {
    async list(taskId?: string,decision?:string) {
      return db.select({ id: githubPublications.id, taskId: githubPublications.taskId, fingerprint: githubPublications.fingerprint, parameters: githubPublications.parameters,
        state: githubPublications.state, receipt: githubPublications.receipt, expiresAt: githubPublications.expiresAt, decidedAt: githubPublications.decidedAt,
      }).from(githubPublications).where(and(eq(githubPublications.ownerId, ownerId), taskId ? eq(githubPublications.taskId, taskId) : undefined,decision?eq(githubPublications.id,decision):undefined)).orderBy(desc(githubPublications.createdAt)).limit(30);
    },
    async submit(raw: ProposalInput) {
      const input = proposalInput.parse(raw);
      return db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${input.taskId}), 19)`);
        const candidate = await candidateFor(tx, ownerId, input.taskId);
        if (!candidate) return 'notFound' as const;
        if (input.branch === candidate.source.branch) return 'invalid' as const;
        const parameters = parametersFor(candidate, input);
        const { id: connectionId, generation } = candidate.connection;
        const signature = approvalFingerprint(ownerId, input.taskId, connectionId, generation, parameters);
        const [prior] = await tx.select().from(githubPublications).where(and(eq(githubPublications.ownerId, ownerId), eq(githubPublications.taskId, input.taskId), sql`${githubPublications.state} in ('pending','approved','publishing','published','uncertain')`)).for('update');
        if (prior) {
          if (prior.fingerprint === signature) return { id: prior.id };
          if (!['approved', 'pending'].includes(prior.state)) return 'busy' as const;
          await tx.update(githubPublications).set({ state: 'superseded' }).where(exact(ownerId, prior.id));
        }
        const [created] = await tx.insert(githubPublications).values({ ownerId, taskId: input.taskId, connectionId, generation, repositoryId: candidate.repo.id, parameters,
          fingerprint: signature, expiresAt: sql`${wallTime} + interval '30 minutes'`,
        }).returning({ id: githubPublications.id });
        return created!;
      });
    },
    async decide(id: string, expected: string, approve: boolean) {
      return db.transaction(async (tx) => {
        const [row] = await tx.select({ proposal: githubPublications, expired: sql<boolean>`${githubPublications.expiresAt} <= ${wallTime}` })
          .from(githubPublications).where(exact(ownerId, id)).for('update');
        if (!row) return 'notFound' as const;
        if (row.proposal.state !== 'pending') return 'busy' as const;
        const recomputed = approvalFingerprint(ownerId, row.proposal.taskId, row.proposal.connectionId, row.proposal.generation, row.proposal.parameters);
        const bound = checkApprovalBinding(expected, row.proposal.fingerprint, recomputed, row.expired);
        if (bound === 'invalid') return 'invalid' as const;
        if (bound === 'expired') {
          await tx.update(githubPublications).set({ state: 'expired' }).where(exact(ownerId, id));
          return 'busy' as const;
        }
        if (approve && !await recheck(tx, row.proposal)) return 'forbidden' as const;
        await tx.update(githubPublications).set({ state: approve ? 'approved' : 'rejected', decidedBy: ownerId, decidedAt: wallTime }).where(exact(ownerId, id));
        return 'saved' as const;
      });
    },
  };
}

export function publicationQueue(db: Database) {
  return {
    async take(id?: string) {
      return db.transaction(async (tx) => {
        await tx.update(githubPublications).set({ state: 'expired' }).where(sql`${githubPublications.state} in ('pending','approved') and ${githubPublications.expiresAt} <= ${wallTime}`);
        await tx.update(githubPublications).set({ state: 'uncertain' }).where(and(eq(githubPublications.state, 'publishing'), sql`${githubPublications.startedAt} < ${wallTime} - interval '100 seconds'`));
        const [proposal] = await tx.select().from(githubPublications).where(and(eq(githubPublications.state, 'approved'), id ? eq(githubPublications.id, id) : undefined))
          .orderBy(asc(githubPublications.createdAt)).limit(1).for('update', { skipLocked: true });
        if (!proposal) return undefined;
        const candidate = proposal.decidedBy === proposal.ownerId ? await recheck(tx, proposal) : null;
        await tx.update(githubPublications).set({ state: candidate ? 'publishing' : 'blocked', startedAt: wallTime }).where(eq(githubPublications.id, proposal.id));
        return candidate ? { proposal, candidate } : undefined;
      });
    },
    async update(id: string, receipt: PublicationReceipt, state: PublicationState = 'publishing') {
      const [row] = await db.update(githubPublications).set({ receipt, state }).where(and(eq(githubPublications.id, id), eq(githubPublications.state, 'publishing'))).returning({ id: githubPublications.id });
      return !!row;
    },
    async permit(id: string) {
      return db.transaction(async (tx) => {
        const [proposal] = await tx.select().from(githubPublications).where(and(eq(githubPublications.id, id), eq(githubPublications.state, 'publishing'), sql`${githubPublications.expiresAt} > ${wallTime}`)).for('update');
        return !!proposal && !!await recheck(tx, proposal);
      });
    },
    async reconcile(id: string) {
      return db.transaction(async (tx) => {
        const [p] = await tx.select().from(githubPublications).where(and(eq(githubPublications.id, id), eq(githubPublications.state, 'uncertain')));
        if (!p) return null;
        const candidate = await recheck(tx, p);
        return candidate && { proposal: p, installationId: candidate.connection.installationId };
      });
    },
    async reconciled(id: string, receipt: PublicationReceipt) {
      if (!receipt.commit || !receipt.pull) return false;
      const [row] = await db.update(githubPublications).set({ state: 'published', receipt }).where(and(eq(githubPublications.id, id), eq(githubPublications.state, 'uncertain'))).returning({ id: githubPublications.id });
      return !!row;
    },
    async expire() {
      await db.update(githubPublications).set({ state: 'expired' }).where(sql`${githubPublications.state} in ('pending','approved') and ${githubPublications.expiresAt} <= ${wallTime}`);
    },
  };
}
