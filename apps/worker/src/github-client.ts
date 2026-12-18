import { createHash, createPrivateKey } from 'node:crypto';
import { closeSync, constants, fstatSync, openSync, readFileSync } from 'node:fs';
import { createAppAuth } from '@octokit/auth-app';
import { Octokit } from '@octokit/rest';
import { codingSourcePath } from '@overdot/core/coding';
import { githubAppInventory, githubBranchSchema, githubCheckSchema, githubInstallationPreview, githubId, githubRepositorySchema, githubSha, repositoryFiles, type GitHubRepository } from '@overdot/core/trust';

const endpoint = 'https://api.github.com';
const utf8 = new TextDecoder('utf-8', { fatal: true });
const nullableId = (id: number | null | undefined) => id ?? null;
export class InstallationScopeDenied extends Error {}

const selectedReadOnly = (installation: { repository_selection: string; suspended_at?: string | null; app_id: number; permissions: object }, appId: number) =>
  installation.app_id === appId && installation.repository_selection === 'selected' && !installation.suspended_at &&
  Object.entries(installation.permissions).every(([key, permission]) => ['metadata', 'contents', 'checks', 'actions'].includes(key) && permission === 'read') &&
  'contents' in installation.permissions && installation.permissions.contents === 'read' && 'metadata' in installation.permissions && installation.permissions.metadata === 'read';

export function githubClient(config: { appId: number; privateKey: string }, controlledOrigin?: string, readOnly = !controlledOrigin) {
  const baseUrl = controlledOrigin ?? endpoint;
  if (controlledOrigin && !/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/u.test(controlledOrigin)) throw new Error('The controlled GitHub origin must be loopback.');
  const options = (auth: string, stop: AbortSignal) => ({ auth, baseUrl, log: { debug() {}, info() {}, warn() {}, error() {} },
    request: { fetch: async (target: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
      if (new URL(String(target)).origin !== baseUrl) throw new Error('The GitHub API origin is fixed.');
      const response = await fetch(target, { ...init, signal: AbortSignal.any([stop, AbortSignal.timeout(6000)]), redirect: 'error' });
      if (!response.body) return response;
      const parts: Buffer[] = [];
      let size = 0;
      for await (const chunk of response.body) {
        size += chunk.length;
        if (size > 1_500_000) throw new Error('GitHub response byte limit exceeded.');
        parts.push(Buffer.from(chunk));
      }
      return new Response(Buffer.concat(parts), { status: response.status, headers: response.headers });
    } },
  });
  const appAuth = createAppAuth(config);
  const authenticatedApp = async (signal: AbortSignal) => new Octokit(options((await appAuth({ type: 'app' })).token, signal));
  async function withToken<T>(signal: AbortSignal, data: { token: string; expires_at: string }, callback: (api: Octokit) => Promise<T>) {
    if (!data.token || data.token.length > 4096) throw new Error('Missing GitHub installation credential.');
    const client = new Octokit(options(data.token, signal));
    try {
      const deadline = Date.parse(data.expires_at);
      if (!Number.isFinite(deadline) || deadline < Date.now() + 10_000 || deadline > Date.now() + 3_900_000) throw new Error('Unexpected GitHub credential lifetime.');
      return await callback(client);
    } finally { await new Octokit(options(data.token, AbortSignal.timeout(4500))).rest.apps.revokeInstallationAccessToken().catch(() => undefined); }
  }
  return {
    appId: config.appId,
    controlledPublication: !!controlledOrigin && !readOnly,
    async inventory(signal: AbortSignal) {
      const api = await authenticatedApp(signal);
      const [{ data: app }, { data: installations }] = await Promise.all([api.rest.apps.getAuthenticated(), api.rest.apps.listInstallations({ per_page: 40 })]);
      if (!app || app.id !== config.appId) throw new InstallationScopeDenied('App identity mismatch.');
      return githubAppInventory.parse({ app: { id: app.id, slug: app.slug, name: app.name }, installations: installations.slice(0, 40).flatMap((installation) => {
        const account = installation.account;
        return account && 'login' in account ? [{ id: installation.id, account: account.login, selectedReadOnly: selectedReadOnly(installation, app.id) }] : [];
      }) });
    },
    async preview(installationId: number, signal: AbortSignal) {
      const app = await authenticatedApp(signal);
      const { data: installation } = await app.rest.apps.getInstallation({ installation_id: githubId.parse(installationId) });
      if (installation.id !== installationId || !selectedReadOnly(installation, config.appId)) throw new InstallationScopeDenied('Use a selected-repository read-only installation.');
      const { data } = await app.rest.apps.createInstallationAccessToken({ installation_id: installationId, permissions: { metadata: 'read' } });
      const repositories = await withToken(signal, data, (api) => discoverRepositories(api));
      return githubInstallationPreview.parse({ installationId, repositories });
    },
    async use<T>(installationId: number, ids: number[], lane: 'catalog' | 'source' | 'checks' | 'governance' | 'publication', effect: (client: Octokit) => Promise<T>, signal: AbortSignal) {
      if (!ids.length || ids.length > 24 || (lane === 'publication' && (!controlledOrigin || readOnly || ids.length !== 1)) || (lane !== 'catalog' && ids.length !== 1)) throw new Error('Unauthorized installation operation.');
      githubId.parse(installationId);
      ids.forEach((id) => githubId.parse(id));
      const app = await authenticatedApp(signal);
      if (readOnly || !controlledOrigin) {
        const { data: installation } = await app.rest.apps.getInstallation({ installation_id: installationId });
        if (installation.id !== installationId || !selectedReadOnly(installation, config.appId)) throw new InstallationScopeDenied('Installation scope changed.');
      }
      const permissions = lane === 'publication' ? { contents: 'write', pull_requests: 'write', checks: 'read' } as const
        : lane === 'catalog' ? { metadata: 'read' } as const
          : lane === 'checks' ? { checks: 'read' } as const : lane === 'governance' ? { actions: 'read', checks: 'read' } as const : { contents: 'read' } as const;
      const { data } = await app.rest.apps.createInstallationAccessToken({ installation_id: installationId, repository_ids: ids, permissions });
      return withToken(signal, data, effect);
    },
  };
}

export type GitHubClient = ReturnType<typeof githubClient>;

function githubAppId() {
  return githubId.safeParse(Number(process.env.OVERDOT_GITHUB_APP_ID)).data;
}

function githubPrivateKey() {
  if (!process.env.OVERDOT_GITHUB_APP_KEY_FILE) return undefined;
  let file: number | undefined;
  try {
    file = openSync(process.env.OVERDOT_GITHUB_APP_KEY_FILE, constants.O_RDONLY | constants.O_NONBLOCK);
    const info = fstatSync(file);
    if (!info.isFile() || info.size < 256 || info.size > 16_384) return undefined;
    const privateKey = readFileSync(file, 'utf8');
    return createPrivateKey(privateKey).asymmetricKeyType === 'rsa' ? privateKey : undefined;
  } catch { return undefined; }
  finally { if (file !== undefined) closeSync(file); }
}

export function configuredGitHub() {
  const appId = githubAppId(), privateKey = appId && githubPrivateKey();
  return appId && privateKey ? githubClient({ appId, privateKey }) : undefined;
}

export function observeGitHubConfiguration() {
  const credential = !!githubPrivateKey();
  return { credential, configured: credential && !!githubAppId() };
}

export const coordinates = ({ owner, name }: GitHubRepository) => ({ owner, repo: name });

export async function discoverRepositories(client: Octokit, allowed?: readonly number[]) {
  const { data } = await client.rest.apps.listReposAccessibleToInstallation({ per_page: 100 });
  return data.repositories.slice(0, 100).filter(({ id }) => !allowed || allowed.includes(id)).flatMap((record) => {
    const parsed = githubRepositorySchema.safeParse({ id: record.id, owner: record.owner?.login, name: record.name, defaultBranch: record.default_branch, private: record.private });
    return parsed.success ? [parsed.data] : [];
  });
}

export async function discoverBranches(client: Octokit, repo: GitHubRepository) {
  const { data } = await client.rest.repos.listBranches({ ...coordinates(repo), per_page: 40 });
  return data.flatMap(({ name, commit }) => {
    const parsed = githubBranchSchema.safeParse({ branch: name, revision: commit.sha });
    return parsed.success ? [parsed.data] : [];
  });
}

export async function discoverCommits(client: Octokit, repo: GitHubRepository, branch: string) {
  const { data } = await client.rest.repos.listCommits({ ...coordinates(repo), sha: `refs/heads/${branch}`, per_page: 24 });
  return data.map(({ sha }) => githubSha.parse(sha));
}

export async function snapshotRevision(client: Octokit, repo: GitHubRepository, branch: string, revision: string) {
  if (!(await discoverCommits(client, repo, branch)).includes(revision)) throw new Error('Commit is not in the bounded branch selection.');
  const location = coordinates(repo);
  const metadata = (await client.rest.repos.get(location)).data;
  if (metadata.id !== repo.id) throw new Error('GitHub repository identity changed.');
  const { data: commit } = await client.rest.git.getCommit({ ...location, commit_sha: revision });
  if (commit.sha !== revision) throw new Error('GitHub commit mismatch.');
  const tree = githubSha.parse(commit.tree.sha);
  const { data: listing } = await client.rest.git.getTree({ ...location, tree_sha: tree, recursive: '1' });
  if (listing.sha !== tree || listing.truncated || listing.tree.length > 100) throw new Error('GitHub tree was not a bounded complete snapshot.');
  let total = 0;
  const files = [];
  for (const entry of listing.tree) {
    const path = codingSourcePath.parse(entry.path);
    if (entry.type === 'tree' && entry.mode === '040000') continue;
    if (entry.type !== 'blob' || entry.mode !== '100644' || typeof entry.size !== 'number' || entry.size > 32000) throw new Error('Unsupported GitHub tree entry.');
    total += entry.size;
    if (total > 110000) throw new Error('GitHub snapshot budget exceeded.');
    const sha = githubSha.parse(entry.sha);
    const { data: blob } = await client.rest.git.getBlob({ ...location, file_sha: sha });
    const bytes = Buffer.from(blob.content, 'base64');
    if (blob.encoding !== 'base64' || blob.sha !== sha || bytes.length !== entry.size || createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex') !== sha) throw new Error('GitHub blob content mismatch.');
    const text = utf8.decode(bytes);
    if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/u.test(text)) throw new Error('Sensitive source blob denied.');
    files.push({ path, text });
  }
  const checked = repositoryFiles.parse(files);
  if (Buffer.byteLength(JSON.stringify(checked)) > 145000) throw new Error('GitHub serialized snapshot budget exceeded.');
  return { source: { repository: repo, branch, tree }, files: checked };
}

export async function readChecks(client: Octokit, repo: GitHubRepository, revision: string) {
  const { data } = await client.rest.checks.listForRef({ ...coordinates(repo), ref: revision, filter: 'all', per_page: 35 });
  return data.check_runs.filter(({ head_sha }) => head_sha === revision).map((check) => githubCheckSchema.parse({ id: check.id, appId: nullableId(check.app?.id), suiteId: nullableId(check.check_suite?.id), name: check.name,
    revision: check.head_sha, status: check.status, conclusion: check.conclusion,
  }));
}
