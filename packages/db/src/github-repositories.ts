import { randomUUID } from 'node:crypto';
import { githubConnectionInput, githubJobResult, githubRequestSchema, repositoryFiles, type GitHubJobResult, type GitHubRequest, type GitHubSource, type RepositoryFiles } from '@overdot/core/trust';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { Database } from './database';
import { codingRepositories, githubConnections, githubJobs, workspaces } from './schema';
import { wallTime, type TaskTransaction } from './task-storage';

const ownConnection = (ownerId: string) => eq(githubConnections.ownerId, ownerId);

export async function bindGitHubConnection(tx: TaskTransaction, raw: unknown, preview?: GitHubJobResult['repositories']) {
  const { ownerId, installationId, repositoryIds } = githubConnectionInput.parse(raw);
  const [workspace] = await tx.select({ ownerId: workspaces.ownerId }).from(workspaces).where(eq(workspaces.ownerId, ownerId)).for('no key update');
  if (!workspace) return false;
  const [prior] = await tx.select().from(githubConnections).where(ownConnection(ownerId)).for('update');
  if (prior?.enabled && prior.installationId === installationId && prior.approved.length === repositoryIds.length && repositoryIds.every((id) => prior.approved.includes(id))) return true;
  const catalog = preview?.filter(({ id }) => repositoryIds.includes(id)) ?? [];
  const status = preview ? 'ready' : 'unchecked';
  await tx.insert(githubConnections).values({ ownerId, installationId, approved: repositoryIds, catalog, status }).onConflictDoUpdate({ target: githubConnections.ownerId,
    set: { installationId, approved: repositoryIds, granted: [], catalog, enabled: true, status, generation: sql`${githubConnections.generation} + 1` },
  });
  await tx.update(codingRepositories).set({ enabled: false, snapshot: null }).where(and(eq(codingRepositories.ownerId, ownerId), sql`${codingRepositories.githubConnectionId} is not null`));
  return true;
}

export const registerGitHubConnection = (db: Database, raw: unknown) => db.transaction((tx) => bindGitHubConnection(tx, raw));

export async function disableGitHubConnection(tx: TaskTransaction, ownerId: string, id: string) {
  await tx.update(githubConnections).set({ enabled: false, granted: [], catalog: [], generation: sql`${githubConnections.generation} + 1` }).where(and(ownConnection(ownerId), eq(githubConnections.id, id)));
  await tx.update(codingRepositories).set({ enabled: false, snapshot: null }).where(and(eq(codingRepositories.ownerId, ownerId), eq(codingRepositories.githubConnectionId, id)));
}

export function githubRepository(db: Database, ownerId: string) {
  return {
    async inventory() {
      const [row] = await db.select({ enabled: githubConnections.enabled, status: githubConnections.status, catalog: githubConnections.catalog, granted: githubConnections.granted }).from(githubConnections).where(ownConnection(ownerId));
      return row;
    },
    async job(id: string) {
      const [row] = await db.select({ id: githubJobs.id, state: githubJobs.state, result: githubJobs.result }).from(githubJobs).where(and(eq(githubJobs.ownerId, ownerId), eq(githubJobs.id, id)));
      return row;
    },
    async request(raw: GitHubRequest) {
      const input = githubRequestSchema.parse(raw);
      return db.transaction(async (tx) => {
        const [connection] = await tx.select().from(githubConnections).where(ownConnection(ownerId)).for('update');
        if (!connection?.enabled) return 'notFound' as const;
        if (input.action === 'disconnect') {
          await disableGitHubConnection(tx, ownerId, connection.id);
          return { saved: true } as const;
        }
        if ('repositoryId' in input && (!connection.approved.includes(input.repositoryId) || !connection.catalog.some(({ id }) => id === input.repositoryId))) return 'notFound' as const;
        if (input.action === 'grant') {
          const grants = connection.granted.filter((id) => id !== input.repositoryId);
          if (input.allowed) grants.push(input.repositoryId);
          await tx.update(githubConnections).set({ granted: grants, generation: connection.generation + 1 }).where(ownConnection(ownerId));
          if (!input.allowed) await tx.update(codingRepositories).set({ enabled: false, snapshot: null }).where(and(eq(codingRepositories.ownerId, ownerId), eq(codingRepositories.githubConnectionId, connection.id),
            sql`${codingRepositories.githubSource}->'repository'->>'id' = ${String(input.repositoryId)}`));
          return { saved: true } as const;
        }
        if ('repositoryId' in input && !connection.granted.includes(input.repositoryId)) return 'forbidden' as const;
        const [job] = await tx.insert(githubJobs).values({ ownerId, connectionId: connection.id, generation: connection.generation, request: input }).onConflictDoNothing().returning({ id: githubJobs.id });
        return job ?? 'busy' as const;
      });
    },
  };
}

export async function governanceBinding(db: Database, ownerId: string, repositoryId: number) {
  const [binding] = await db.select().from(githubConnections).where(and(ownConnection(ownerId), eq(githubConnections.enabled, true), eq(githubConnections.status, 'ready')));
  const repository = binding?.catalog.find(({ id }) => id === repositoryId && binding.approved.includes(id) && binding.granted.includes(id));
  return binding && repository ? { id: binding.id, generation: binding.generation, installationId: binding.installationId, repository } : undefined;
}

export function registrationJobs(db: Database) {
  return {
    async claim() {
      return db.transaction(async (tx) => {
        await tx.update(githubJobs).set({ state: 'failed' }).where(and(eq(githubJobs.state, 'running'), sql`${githubJobs.startedAt} < ${wallTime} - interval '100 seconds'`));
        const [job] = await tx.select().from(githubJobs).where(eq(githubJobs.state, 'queued')).orderBy(asc(githubJobs.createdAt), asc(githubJobs.id)).limit(1).for('update', { skipLocked: true });
        if (!job) return undefined;
        await tx.update(githubJobs).set({ state: 'running', startedAt: wallTime }).where(eq(githubJobs.id, job.id));
        const [connection] = await tx.select().from(githubConnections).where(and(eq(githubConnections.id, job.connectionId), eq(githubConnections.generation, job.generation), eq(githubConnections.enabled, true)));
        return { job, connection };
      });
    },
    async finish(job: typeof githubJobs.$inferSelect, result?: GitHubJobResult, pin?: { source: GitHubSource; files: RepositoryFiles }) {
      return db.transaction(async (tx) => {
        const [connection] = await tx.select().from(githubConnections).where(and(eq(githubConnections.id, job.connectionId), eq(githubConnections.ownerId, job.ownerId), eq(githubConnections.generation, job.generation), eq(githubConnections.enabled, true))).for('update');
        const [stillRunning] = await tx.select({ id: githubJobs.id }).from(githubJobs).where(and(eq(githubJobs.id, job.id), eq(githubJobs.state, 'running'))).for('update');
        if (!stillRunning) return;
        let output = connection && result ? githubJobResult.parse(result) : null;
        if (connection && job.request.action === 'refresh') {
          if (output?.repositories) {
            const catalog = output.repositories.filter(({ id }) => connection.approved.includes(id));
            const granted = connection.granted.filter((id) => catalog.some((repo) => repo.id === id));
            await tx.update(githubConnections).set({ status: 'ready', catalog, granted, ...(granted.length !== connection.granted.length ? { generation: connection.generation + 1 } : {}) }).where(eq(githubConnections.id, connection.id));
            for (const id of connection.granted.filter((prior) => !granted.includes(prior))) await tx.update(codingRepositories).set({ enabled: false, snapshot: null })
              .where(and(eq(codingRepositories.ownerId, job.ownerId), eq(codingRepositories.githubConnectionId, connection.id), sql`${codingRepositories.githubSource}->'repository'->>'id' = ${String(id)}`));
            output.repositories = catalog;
          } else await tx.update(githubConnections).set({ status: 'unavailable' }).where(eq(githubConnections.id, connection.id));
        }
        if (job.request.action === 'pin') {
          const selected = job.request;
          if (!connection || !pin || !output || !connection.granted.includes(selected.repositoryId) || pin.source.repository.id !== selected.repositoryId || pin.source.branch !== selected.branch) output = null;
          else {
            const [existing] = await tx.select({ id: codingRepositories.id }).from(codingRepositories).where(and(eq(codingRepositories.ownerId, job.ownerId), eq(codingRepositories.githubConnectionId, connection.id),
              eq(codingRepositories.enabled, true), eq(codingRepositories.revision, selected.revision), eq(codingRepositories.branch, selected.branch), sql`${codingRepositories.githubSource}->'repository'->>'id' = ${String(selected.repositoryId)}`)).limit(1);
            if (existing) output.repositoryId = existing.id;
            else {
              const rows = await tx.select({ id: codingRepositories.id }).from(codingRepositories).where(and(eq(codingRepositories.ownerId, job.ownerId), eq(codingRepositories.enabled, true))).limit(8);
              if (rows.length === 8) output = null;
              else {
                const id = randomUUID();
                await tx.insert(codingRepositories).values({ id, ownerId: job.ownerId, githubConnectionId: connection.id, githubSource: pin.source, snapshot: repositoryFiles.parse(pin.files),
                  name: `${pin.source.repository.owner}/${pin.source.repository.name}`.slice(0, 80), generic: true, branch: selected.branch, revision: selected.revision,
                });
                output.repositoryId = id;
              }
            }
          }
        }
        await tx.update(githubJobs).set({ state: output ? 'completed' : 'failed', result: output }).where(eq(githubJobs.id, job.id));
      });
    },
  };
}
