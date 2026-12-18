export { isPublicSite } from './site-mode';

export function communityRepository(env: NodeJS.ProcessEnv = process.env) {
  const repository = env.OVERDOT_COMMUNITY_REPOSITORY;
  if (!repository ||
    !/^https:\/\/github\.com\/[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9_-][A-Za-z0-9_.-]{0,99}$/u.test(repository) ||
    repository.endsWith('.git')) return undefined;
  return repository;
}

export function communitySource(env: NodeJS.ProcessEnv = process.env) {
  const repository = communityRepository(env);
  const revision = env.OVERDOT_COMMUNITY_REVISION;
  if (!repository || !revision || !/^[a-f0-9]{40}$/u.test(revision)) return undefined;
  const tree = repository + '/tree/' + revision;
  return {
    tree,
    revision,
    archive: repository + '/archive/' + revision + '.zip',
    clone: 'git clone --no-checkout ' + repository + '.git overdot-community &&\ncd overdot-community &&\ngit checkout --detach ' + revision,
  };
}
