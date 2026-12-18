import { randomUUID, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { personalArtifactStore } from './personal-storage';
import { personalCommunity, remoteStorage, artifactDirectory } from '@overdot/core/config';
import { managedArtifactStore } from './object-storage';
import { localArtifactStore } from './artifact-store';

export function configuredStore() {
  if (personalCommunity()) return personalArtifactStore();
  const env = process.env;
  const directory = artifactDirectory();
  if (!remoteStorage()) return directory ? localArtifactStore(directory) : undefined;
  const endpoint = env.OVERDOT_S3_ENDPOINT ?? '';
  const style = env.OVERDOT_S3_STYLE ?? 'path';
  if (
    !['path', 'virtual'].includes(style) ||
    (env.OVERDOT_MANAGED_COMMUNITY === '1' && !endpoint.startsWith('https://'))
  )
    throw new Error('Review the S3 endpoint and style.');
  const credential = env.OVERDOT_S3_CREDENTIAL_FILE
    ? JSON.parse(readFileSync(env.OVERDOT_S3_CREDENTIAL_FILE, 'utf8'))
    : {
        accessKeyId: env.OVERDOT_S3_ACCESS_KEY_ID ?? '',
        secretAccessKey: env.OVERDOT_S3_SECRET_ACCESS_KEY ?? '',
      };
  if (typeof credential?.accessKeyId !== 'string' || typeof credential.secretAccessKey !== 'string')
    throw new Error('Missing storage credentials.');
  return managedArtifactStore({
    endpoint,
    virtual: style === 'virtual',
    bucket: env.OVERDOT_S3_BUCKET ?? '',
    region: env.OVERDOT_S3_REGION ?? '',
    credential,
  });
}

export async function checkStore() {
  const store = personalCommunity() ? personalArtifactStore(true) : configuredStore();
  if (!store) throw new Error('Storage required.');
  const id = randomUUID(),
    owner = randomUUID(),
    value = randomBytes(32);
  await store.put(id, value, owner);
  try {
    const result = await store.get(id, value.length, owner);
    if (!result || !value.equals(result)) throw new Error('Object readback failed.');
  } finally {
    await store.remove(id, owner);
  }
}
