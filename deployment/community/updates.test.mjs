import assert from 'node:assert/strict';
import test from 'node:test';
import { checkRelease, latestRelease, version } from '../../apps/web/src/server/community-release.ts';
import { newer, packageName, releaseSchema } from '../../apps/web/src/lib/community-release.ts';
import { version as desktop } from '../desktop/version.mjs';

const release = (tag_name, options = {}) => ({
  tag_name, draft: false, published_at: '2026-01-01T00:00:00Z', prerelease: false, assets: [], ...options,
});

test('the app reports the desktop version and compares three numeric components', () => {
  assert.equal(version, desktop);
  assert.equal(newer('0.4.10', '0.4.9'), true);
  assert.equal(newer('0.9.9', '0.10.0'), false);
  assert.equal(newer('1.0.0', '0.99.99'), true);
  assert.equal(newer(version, version), false);
});

test('only published numeric tags in the selected channel are eligible', () => {
  const list = [release('v0.4.9'), release('v0.4.11', { prerelease: true }), release('v0.4.10'),
    release('v2.0.0', { draft: true }), release('v3.0.0', { published_at: null }), release('v04.0.0'),
    release('v9.0.0-beta.1'), release('v9.0.0/../../other'), release('unrelated'), null];
  assert.equal(latestRelease(list, false).version, '0.4.10');
  assert.equal(latestRelease(list, true).version, '0.4.11');
  for (const invalid of [[], null, {}, [release('v1.0.0', { prerelease: true })]]) {
    assert.throws(() => latestRelease(invalid, false));
  }
});

test('offer only uploaded packages for the exact tag and discard remote URLs', () => {
  const asset = (name, state = 'uploaded', size = 10) => ({ name, state, size, digest: 'sha256:' + 'a'.repeat(64), browser_download_url: 'https://example.invalid' });
  const result = latestRelease([release('v1.2.3', { assets: [
    asset('SHA256SUMS'), asset('Overdot-1.2.3-Setup-x64.exe'), asset('Overdot-1.2.4-mac-arm64.zip'),
    asset('Overdot-1.2.3-linux-x64.tar.gz', 'new'), asset('Overdot-1.2.3-ubuntu-26.04-amd64.deb', 'uploaded', 0),
  ] })], false);
  assert.deepEqual(result, { version: '1.2.3', preview: false, downloads: ['windows'] });
  assert.equal(packageName(result.version, 'windows'), 'Overdot-1.2.3-Setup-x64.exe');
  assert.equal(releaseSchema.safeParse({ ...result, version: '1.2.3?redirect' }).success, false);
  assert.equal(releaseSchema.safeParse({ ...result, downloads: ['../payload'] }).success, false);
});

test('keep release notes but withhold direct downloads for incomplete or ambiguous metadata', () => {
  const sums = { name: 'SHA256SUMS', state: 'uploaded', size: 733, digest: 'sha256:' + 'b'.repeat(64) };
  const binary = { ...sums, name: packageName('1.2.3', 'mac') };
  const check = assets => latestRelease([release('v1.2.3', { assets })], true);
  assert.deepEqual(check([sums, binary]).downloads, ['mac']);
  for (const assets of [[binary], [sums, binary, binary], [sums, sums, binary], [{ ...sums, state: 'new' }, binary],
    [{ ...sums, digest: null }, binary], [sums, { ...binary, digest: undefined }], [sums, { ...binary, digest: 'sha256:bad' }],
    [sums, { ...binary, size: 1.5 }]]) {
    assert.deepEqual(check(assets), { version: '1.2.3', preview: false, downloads: [] });
  }
});

test('deduplicate anonymous requests and expire rate limit failures', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000 });
  const request = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://api.github.com/repos/pablo-cano/overdot/releases?per_page=30');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    assert.equal(new Headers(options.headers).has('Authorization'), false);
    return Response.json([release('v1.2.3')]);
  });
  request.mock.mockImplementationOnce(async () => new Response(null, { status: 403 }));
  await assert.rejects(checkRelease());
  await assert.rejects(checkRelease());
  assert.equal(request.mock.callCount(), 1);
  t.mock.timers.tick(31000);
  const a = checkRelease();
  assert.equal(a, checkRelease());
  assert.equal((await a).version, '1.2.3');
  assert.equal(request.mock.callCount(), 2);
});
