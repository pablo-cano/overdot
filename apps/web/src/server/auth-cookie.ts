export function authCookiePrefix(origin: string, fence: { installation?: string | undefined; fixture?: string | boolean | undefined }, communityId?: string) {
  if (communityId && !/^[a-f0-9]{64}$/u.test(communityId)) throw new Error('Review the Community cookie namespace.');
  const url = new URL(origin);
  if (fence.installation) return `overdot-cloud-${fence.installation.slice(0,16)}`;
  if (fence.fixture) return `overdot-test-${url.port}`;
  if (!communityId) return 'overdot';
  return `overdot-community-${communityId.slice(0,16)}-${url.port || (url.protocol === 'https:' ? '443' : '80')}`;
}
