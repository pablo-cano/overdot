import { createHash, createHmac } from 'node:crypto';
import { artifactLimits, idSchema, type ArtifactStore } from '@overdot/core';

export type ObjectCredential = { accessKeyId: string; secretAccessKey: string; sessionToken?: string };
type ObjectStoreConfig = {
  virtual?: boolean;
  endpoint: string;
  bucket: string;
  region: string;
  credential: ObjectCredential;
  transport?: typeof fetch;
};
const digest = (bytes: string | Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const hmac = (key: Uint8Array | string, value: string) => createHmac('sha256', key).update(value).digest();
const empty = digest('');

export function signedObjectHeaders(
  method: 'PUT' | 'GET' | 'DELETE',
  url: URL,
  region: string,
  credential: ObjectCredential,
  payloadHash: string,
  metadata: Record<string, string>,
  now = new Date(),
) {
  const at = now.toISOString().replace(/[-:]|\.\d{3}/gu, '');
  const day = at.slice(0, 8);
  const signedEntries = Object.entries({
    ...metadata,
    host: url.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': at,
    ...(credential.sessionToken ? { 'x-amz-security-token': credential.sessionToken } : {}),
  }).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const signedNames = signedEntries.map(([name]) => name).join(';');
  const canonicalHeaders = signedEntries.map(([name, value]) => `${name}:${value.trim()}\n`).join('');
  const scope = `${day}/${region}/s3/aws4_request`;
  const canonical = [method, url.pathname, '', canonicalHeaders, signedNames, payloadHash].join('\n');
  const input = ['AWS4-HMAC-SHA256', at, scope, digest(canonical)].join('\n');
  const key = hmac(hmac(hmac(hmac(`AWS4${credential.secretAccessKey}`, day), region), 's3'), 'aws4_request');
  const signature = hmac(key, input).toString('hex');
  return Object.fromEntries([
    ...signedEntries,
    [
      'authorization',
      `AWS4-HMAC-SHA256 Credential=${credential.accessKeyId}/${scope}, SignedHeaders=${signedNames}, Signature=${signature}`,
    ],
  ]);
}

export function managedArtifactStore(config: ObjectStoreConfig): ArtifactStore {
  const endpoint = new URL(config.endpoint);
  if (
    endpoint.pathname !== '/' ||
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash ||
    (endpoint.protocol !== 'https:' &&
      !(
        endpoint.protocol === 'http:' &&
        ((endpoint.hostname === '127.0.0.1' && Number(endpoint.port) > 3211) ||
          endpoint.origin === 'http://objects:8333')
      ))
  )
    throw new Error('Review the fixed managed object endpoint.');
  if (
    !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/u.test(config.bucket) ||
    !/^[a-z0-9][a-z0-9-]{1,35}$/u.test(config.region) ||
    !/^[A-Za-z0-9_-]{3,128}$/u.test(config.credential.accessKeyId) ||
    !/^[!-~]{12,200}$/u.test(config.credential.secretAccessKey) ||
    (config.credential.sessionToken && !/^[!-~]{1,8192}$/u.test(config.credential.sessionToken))
  )
    throw new Error('Review the managed object configuration.');
  if (config.virtual) endpoint.hostname = `${config.bucket}.${endpoint.hostname}`;
  const transport = config.transport ?? fetch;
  const location = (id: string, ownerId?: string) => {
    if (!idSchema.safeParse(id).success || !ownerId || !/^[A-Za-z0-9_-]{1,128}$/u.test(ownerId))
      throw new Error('Missing or invalid object scope.');
    const scope = digest(`overdot-workspace-v1:${ownerId}`);
    return {
      scope,
      url: new URL(`${config.virtual ? '' : '/' + config.bucket}/overdot/${scope}/${id}`, endpoint),
    };
  };
  const request = (
    method: 'PUT' | 'GET' | 'DELETE',
    url: URL,
    metadata: Record<string, string>,
    sha: string,
    value?: Uint8Array,
  ) =>
    transport(url, {
      method,
      headers: signedObjectHeaders(method, url, config.region, config.credential, sha, metadata),
      body: value ? new Uint8Array(value).buffer : undefined,
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(6000),
    });
  return {
    async put(id, value, ownerId) {
      if (!value.byteLength || value.byteLength > artifactLimits.bytes)
        throw new Error('Object exceeds the fixed byte bound.');
      const { url, scope } = location(id, ownerId);
      const sha = digest(value);
      const response = await request(
        'PUT',
        url,
        {
          'if-none-match': '*',
          'content-type': 'application/octet-stream',
          'x-amz-meta-overdot-scope': scope,
          'x-amz-meta-overdot-sha256': sha,
        },
        sha,
        value,
      );
      await response.body?.cancel();
      if (response.status !== 200 && response.status !== 201) throw new Error('Managed object was not stored.');
    },
    async get(id, expected, ownerId) {
      const { url, scope } = location(id, ownerId);
      if (!Number.isSafeInteger(expected) || expected < 1 || expected > artifactLimits.bytes) return undefined;
      try {
        const response = await request('GET', url, {}, empty);
        const sha = response.headers.get('x-amz-meta-overdot-sha256');
        if (
          !response.ok ||
          response.headers.get('x-amz-meta-overdot-scope') !== scope ||
          response.headers.get('content-length') !== String(expected) ||
          !sha ||
          !/^[a-f0-9]{64}$/u.test(sha) ||
          !response.body
        ) {
          await response.body?.cancel();
          return undefined;
        }
        const stream = response.body.getReader(),
          result = Buffer.alloc(expected);
        let count = 0;
        try {
          for (;;) {
            const item = await stream.read();
            if (item.done) break;
            if (count + item.value.byteLength > expected) {
              await stream.cancel();
              return undefined;
            }
            result.set(item.value, count);
            count += item.value.byteLength;
          }
        } finally {
          stream.releaseLock();
        }
        if (count === expected && digest(result) === sha) return result;
      } catch {
        return undefined;
      }
    },
    async remove(id, ownerId) {
      const { url } = location(id, ownerId);
      const response = await request('DELETE', url, {}, empty);
      await response.body?.cancel();
      if (response.status !== 204 && response.status !== 404)
        throw new Error('Managed object removal is pending.');
    },
  };
}
