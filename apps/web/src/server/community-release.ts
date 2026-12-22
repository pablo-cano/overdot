import { z } from 'zod';
import manifest from '../../../../package.json';
import { newer, packageName, packages, productVersion, type DesktopPackage, type Release } from '../lib/community-release';

export const version = productVersion.parse(manifest.version);
export const previews = manifest.releaseChannel === 'preview';

const published = z.object({
  tag_name: z.string().startsWith('v').transform(tag => tag.slice(1)).pipe(productVersion),
  draft: z.literal(false),
  published_at: z.iso.datetime(),
  prerelease: z.boolean(),
  assets: z.array(z.object({ name: z.string(), state: z.string(), size: z.number(), digest: z.string().nullish() })),
});

export function latestRelease(data: unknown, includePreviews: boolean) {
  if (!Array.isArray(data)) throw Error('Invalid release list');
  let latest: Release | undefined;
  for (const item of data) {
    const parsed = published.safeParse(item);
    if (!parsed.success) continue;
    const { tag_name: tag, prerelease, assets } = parsed.data;
    if ((!includePreviews && prerelease) || (latest && !newer(tag, latest.version))) continue;
    const available = (name: string) => {
      const matches = assets.filter(asset => asset.name === name);
      const file = matches[0];
      return matches.length === 1 && file?.state === 'uploaded' && Number.isSafeInteger(file.size) &&
        file.size > 0 && /^sha256:[a-f0-9]{64}$/u.test(file.digest ?? '');
    };
    const downloads = available('SHA256SUMS')
      ? (Object.keys(packages) as DesktopPackage[]).filter(key => available(packageName(tag, key)))
      : [];
    latest = { version: tag, preview: prerelease, downloads };
  }
  if (!latest) throw Error('No matching release');
  return latest;
}

async function fetchRelease() {
  const response = await fetch('https://api.github.com/repos/pablo-cano/overdot/releases?per_page=30', {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Overdot-Community' },
    redirect: 'error', cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw Error('Release check unavailable');
  return latestRelease(await response.json(), previews);
}

let cached: { expires: number; result: Promise<Release> } | undefined;

export function checkRelease() {
  if (!cached || cached.expires <= Date.now()) {
    const entry = { expires: Date.now() + 120_000, result: fetchRelease() };
    entry.result.catch(() => { entry.expires = Date.now() + 30_000; });
    cached = entry;
  }
  return cached.result;
}
