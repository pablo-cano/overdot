import type { Octokit } from '@octokit/rest';
import type { Database } from '@overdot/db';
import { publicationQueue } from '@overdot/db/queue';
import { githubId, githubSha, type PublicationParameters, type PublicationReceipt } from '@overdot/core/trust';
import { coordinates, readChecks, type GitHubClient } from './github-client';

type Location = ReturnType<typeof coordinates>;

async function getRef(api: Octokit, location: Location, branch: string) {
  try { return (await api.rest.git.getRef({ ...location, ref: `heads/${branch}` })).data.object.sha; }
  catch (error) {
    if (error && typeof error === 'object' && 'status' in error && error.status === 404) return null;
    throw error;
  }
}

const bodyFor = (params: PublicationParameters, fingerprint: string) => `${params.body}\n\nOverdot approval: ${fingerprint}`;

async function findPull(api: Octokit, location: Location, params: PublicationParameters, commit: string, fingerprint: string) {
  const { data } = await api.rest.pulls.list({ ...location, head: `${location.owner}:${params.branch}`, base: params.source.branch, state: 'all', per_page: 30 });
  const exact = data.filter((pull) => pull.head.ref === params.branch && pull.head.sha === commit && pull.head.repo?.id === params.source.repository.id &&
    pull.base.ref === params.source.branch && pull.base.repo.id === params.source.repository.id && pull.base.sha === params.base && pull.title === params.title && pull.body === bodyFor(params, fingerprint));
  if (data.length && exact.length !== 1) throw new Error('Publication destination is not uniquely bound.');
  return exact[0] ? githubId.parse(exact[0].number) : undefined;
}

export async function publishControlled(db: Database, client: GitHubClient, stop: AbortSignal, id?: string) {
  if (!client.controlledPublication) return false;
  const queue = publicationQueue(db);
  const work = await queue.take(id);
  if (!work) return false;
  const { candidate, proposal } = work;
  const params = proposal.parameters;
  const location = coordinates(params.source.repository);
  const receipt: PublicationReceipt = {};
  let writeInvoked = false;
  const signal = AbortSignal.any([stop, AbortSignal.timeout(70_000)]);
  const persist = async () => { if (!await queue.update(proposal.id, receipt)) throw new Error('Publication receipt no longer held.'); };
  const permit = async () => { signal.throwIfAborted(); if (!await queue.permit(proposal.id)) throw new Error('Publication authorization revoked.'); };
  try {
    await client.use(candidate.connection.installationId, [params.source.repository.id], 'publication', async (api) => {
      if ((await api.rest.repos.get(location)).data.id !== params.source.repository.id || await getRef(api, location, params.source.branch) !== params.base || await getRef(api, location, params.branch)) throw new Error('Base or proposed branch is not eligible.');
      await permit();
      writeInvoked = true;
      const tree = (await api.rest.git.createTree({ ...location, base_tree: params.source.tree, tree: candidate.changes.map(({ path, text }) => text === null
        ? { path, sha: null, type: 'blob', mode: '100644' } : { path, content: text, type: 'blob', mode: '100644' }),
      })).data.sha;
      await permit();
      const identity = { name: 'Overdot', email: 'overdot@example.test', date: proposal.decidedAt!.toISOString() };
      receipt.commit = githubSha.parse((await api.rest.git.createCommit({ ...location, tree: githubSha.parse(tree), parents: [params.base],
        message: `Overdot candidate ${params.candidate}`, author: identity, committer: identity })).data.sha);
      await permit();
      receipt.refAttempted = true;
      await persist();
      const { data: ref } = await api.rest.git.createRef({ ...location, ref: `refs/heads/${params.branch}`, sha: receipt.commit });
      if (ref.object.sha !== receipt.commit || ref.ref !== `refs/heads/${params.branch}`) throw new Error('Branch receipt does not match the candidate.');
      if (await getRef(api, location, params.source.branch) !== params.base || await getRef(api, location, params.branch) !== receipt.commit) throw new Error('A branch changed after publication started.');
      const existing = await findPull(api, location, params, receipt.commit, proposal.fingerprint);
      if (existing) { receipt.pull = existing; return; }
      await permit();
      receipt.pullAttempted = true;
      await persist();
      const { data: pull } = await api.rest.pulls.create({ ...location, head: params.branch, base: params.source.branch, title: params.title, body: bodyFor(params, proposal.fingerprint), draft: true, maintainer_can_modify: false });
      if (pull.head.sha !== receipt.commit || pull.head.repo?.id !== params.source.repository.id || pull.base.sha !== params.base || pull.base.repo.id !== params.source.repository.id ||
        pull.title !== params.title || pull.body !== bodyFor(params, proposal.fingerprint)) throw new Error('Pull request receipt does not match the authorization.');
      receipt.pull = githubId.parse(pull.number);
    }, signal);
    receipt.checks = await client.use(candidate.connection.installationId, [params.source.repository.id], 'checks', (api) => readChecks(api, params.source.repository, receipt.commit!), signal).catch(() => undefined);
    await queue.update(proposal.id, receipt, 'published');
  } catch { await queue.update(proposal.id, receipt, writeInvoked ? 'uncertain' : 'blocked'); }
  return true;
}

export async function reconcileControlled(db: Database, client: GitHubClient, id: string, signal: AbortSignal) {
  if (!client.controlledPublication) return false;
  const queue = publicationQueue(db);
  const work = await queue.reconcile(id);
  if (!work?.proposal.receipt.commit || !work.proposal.receipt.refAttempted || !work.proposal.receipt.pullAttempted) return false;
  const { proposal } = work;
  const commit = proposal.receipt.commit!;
  const { parameters: params } = proposal;
  const location = coordinates(params.source.repository);
  const pull = await client.use(work.installationId, [params.source.repository.id], 'publication', async (api) => {
    if ((await api.rest.repos.get(location)).data.id !== params.source.repository.id || await getRef(api, location, params.branch) !== commit) return undefined;
    return findPull(api, location, params, commit, proposal.fingerprint);
  }, signal).catch(() => undefined);
  if (!pull) return false;
  const checks = await client.use(work.installationId, [params.source.repository.id], 'checks', (api) => readChecks(api, params.source.repository, commit), signal).catch(() => undefined);
  return queue.reconciled(id, { ...proposal.receipt, pull, checks });
}
