import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const [platform, source, acceptance] = process.argv.slice(2);
if (!['railway', 'render', 'vercel'].includes(platform) || acceptance !== '--verified')
  throw Error(
    'Use buttons.mjs <provider> <public URL> --verified only after completing the acceptance checklist.',
  );
async function read(url) {
  const r = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw Error('Public resource unavailable.');
  return r;
}
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const verify = async (repo, path, ref) => {
  const remote = await read('https://raw.githubusercontent.com/' + repo + '/' + ref + '/' + path);
  if (digest(new Uint8Array(await remote.arrayBuffer())) !== digest(readFileSync(path)))
    throw Error('Release files differ from the tested checkout.');
};
let label, badge, href;
if (platform === 'railway') {
  if (!/^https:\/\/railway\.com\/deploy\/[a-zA-Z0-9_-]+$/u.test(source))
    throw Error('Supply the published Railway template URL.');
  await read(source);
  label = 'Deploy on Railway';
  badge = 'https://railway.com/button.svg';
  href = source;
} else {
  const repo = source?.match(/^https:\/\/github\.com\/([a-zA-Z0-9_-]+\/[a-zA-Z0-9_.-]+)$/u)?.[1];
  if (!repo || repo.endsWith('.git'))
    throw Error('Supply the canonical HTTPS URL of the public GitHub repository.');
  const revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const head = await (await read('https://api.github.com/repos/' + repo + '/commits/HEAD')).json();
  if (head.sha !== revision) throw Error('Public default branch does not match the reviewed checkout.');
  if (platform === 'render') {
    for (const path of ['render.yaml', 'Dockerfile', 'deployment/community/start.sh'])
      await verify(repo, path, revision);
    label = 'Deploy to Render';
    badge = 'https://render.com/images/deploy-to-render-button.svg';
    href = 'https://render.com/deploy?repo=' + encodeURIComponent(source);
  } else {
    await verify(repo, 'apps/web/vercel.json', revision);
    label = 'Deploy Web on Vercel';
    badge = 'https://vercel.com/button';
    const env = [
      'APP_URL',
      'AUTH_SECRET',
      'DATABASE_URL',
      'INVITE_CODE',
      'SETUP_TOKEN',
      'S3_BUCKET',
      'S3_ENDPOINT',
      'S3_REGION',
      'S3_ACCESS_KEY_ID',
      'S3_SECRET_ACCESS_KEY',
      'S3_STYLE',
    ]
      .map((k) => 'OVERDOT_' + k)
      .join(',');
    href =
      'https://vercel.com/new/clone?' +
      new URLSearchParams({ 'repository-url': source, 'root-directory': 'apps/web', env });
  }
}
const image = await read(badge);
if (!image.headers.get('content-type')?.startsWith('image/svg+xml')) throw Error('Provider badge unavailable.');
console.log('[![' + label + '](' + badge + ')](' + href + ')');
