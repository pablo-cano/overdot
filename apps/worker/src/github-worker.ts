import { setTimeout as delay } from 'node:timers/promises';
import type { Database } from '@overdot/db';
import { githubAdmin, registrationJobs, publicationQueue } from '@overdot/db/queue';
import { configuredGitHub, discoverBranches, discoverCommits, discoverRepositories, readChecks, snapshotRevision, InstallationScopeDenied, type GitHubClient } from './github-client';

export async function executeGitHubRead(db: Database, client: GitHubClient | undefined, stop: AbortSignal) {
  const queue = registrationJobs(db);
  const claimed = await queue.claim();
  if (!claimed) return false;
  const { connection, job } = claimed;
  const request = job.request;
  const signal = AbortSignal.any([stop, AbortSignal.timeout(70_000)]);
  try {
    if (!connection || !client) throw new Error('GitHub connection not available.');
    if (request.action === 'refresh') {
      const repositories = await client.use(connection.installationId, connection.approved, 'catalog', (api) => discoverRepositories(api, connection.approved), signal);
      await queue.finish(job, { repositories });
    } else if (request.action !== 'grant' && request.action !== 'disconnect') {
      const repo = connection.catalog.find(({ id }) => id === request.repositoryId);
      if (!repo || !connection.granted.includes(repo.id)) throw new Error('GitHub repository not granted.');
      if (request.action === 'pin') {
        const pin = await client.use(connection.installationId, [repo.id], 'source', (api) => snapshotRevision(api, repo, request.branch, request.revision), signal);
        await queue.finish(job, {}, pin);
      } else {
        const result = await client.use(connection.installationId, [repo.id], request.action === 'checks' ? 'checks' : 'source', async (api) => {
          if (request.action === 'branches') return { branches: await discoverBranches(api, repo) };
          if (request.action === 'commits') return { revisions: await discoverCommits(api, repo, request.branch) };
          return { checks: await readChecks(api, repo, request.revision) };
        }, signal);
        await queue.finish(job, result);
      }
    } else await queue.finish(job);
  } catch { await queue.finish(job); }
  return true;
}

export async function runGitHubOnboarding(db: Database, client: GitHubClient | undefined, stop: AbortSignal) {
  const admin = githubAdmin(db);
  const request = await admin.take(client?.appId);
  if (!request) return;
  if (!client) { await admin.finish(request.version, 'noCredential'); return; }
  const signal = AbortSignal.any([stop, AbortSignal.timeout(17_000)]);
  try {
    if (!request.installationId) await admin.finish(request.version, 'ready', await client.inventory(signal));
    else await admin.finish(request.version, 'ready', request.inventory, await client.preview(request.installationId, signal));
  } catch (error) {
    const status = error && typeof error === 'object' && 'status' in error ? error.status : null;
    await admin.finish(request.version, error instanceof InstallationScopeDenied ? 'scopeDenied' : status === 401 || status === 403 ? 'authentication' : status === 429 ? 'rateLimited' : 'unavailable', request.inventory);
  }
}

export async function runGitHubWorker(db: Database, stop: AbortSignal) {
  let expireAt = 0;
  while (!stop.aborted) {
    try {
      const client = configuredGitHub();
      if (Date.now() >= expireAt) { await publicationQueue(db).expire(); expireAt = Date.now() + 3500; await runGitHubOnboarding(db, client, stop); }
      if (await executeGitHubRead(db, client, stop)) continue;
    } catch { console.warn(JSON.stringify({ event: 'github_queue_unavailable' })); }
    await delay(1100, undefined, { signal: stop }).catch(() => undefined);
  }
}
