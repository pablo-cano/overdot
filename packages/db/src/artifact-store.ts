import { constants } from 'node:fs';
import { lstat, mkdir, open, realpath, unlink } from 'node:fs/promises';
import { isAbsolute, join, parse, resolve } from 'node:path';
import { artifactLimits, idSchema, type ArtifactStore } from '@overdot/core';
import { assertArtifactTarget } from './deployment';

export function localArtifactStore(base: string): ArtifactStore {
  const root = resolve(base);
  const volume = parse(root).root;
  const windows = volume !== '/';
  if (!isAbsolute(base) || root === volume) throw new Error('Artifact storage requires a dedicated absolute directory.');
  async function path(id: string) {
    if (!idSchema.safeParse(id).success) throw new Error('Invalid object identity.');
    await assertArtifactTarget(root);
    await mkdir(root, { recursive: true, mode: 0o700 });
    if (await realpath(root) !== root) throw new Error('Artifact storage cannot follow symlinks.');
    return join(root, id);
  }
  async function syncDirectory() {
    if (windows) return;
    const directory = await open(root, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
    try { await directory.sync(); }
    finally { await directory.close(); }
  }
  return {
    async put(id, value) {
      if (!value.byteLength || value.byteLength > artifactLimits.bytes) throw new Error('Artifact exceeds storage bounds.');
      const target = await path(id);
      const file = await open(target, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
      try { await file.writeFile(value); await file.sync(); await syncDirectory(); }
      catch (error) { await unlink(target).catch(() => undefined); throw error; }
      finally { await file.close(); }
    },
    async get(id, expected) {
      if (!Number.isInteger(expected) || expected < 1 || expected > artifactLimits.bytes) return undefined;
      try {
        const source = await path(id);
        if (windows && !(await lstat(source)).isFile()) return undefined;
        const file = await open(source, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
        try {
          const info = await file.stat();
          if (!info.isFile() || info.size !== expected) return undefined;
          const value = Buffer.alloc(expected);
          let position = 0;
          while (position < expected) {
            const { bytesRead } = await file.read(value, position, expected - position, position);
            if (!bytesRead) return undefined;
            position += bytesRead;
          }
          if ((await file.stat()).size !== expected) return undefined;
          return value;
        } finally { await file.close(); }
      } catch { return undefined; }
    },
    async remove(id) {
      try { await unlink(await path(id)); await syncDirectory(); }
      catch (error) { if (!(error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT')) throw error; }
    },
  };
}
