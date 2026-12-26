import { constants } from 'node:fs';
import { lstat, open, realpath } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { localOrSecure } from '@overdot/core/api-client';
import { deviceMessage, counts, type DeviceMessage } from '@overdot/core';
export async function inspectText(folder: string, name: string) {
  if (!/^[a-zA-Z0-9_-]{1,96}\.txt$/i.test(name)) throw Error('Use a plain text filename');
  const root = await realpath(resolve(folder));
  const path = join(root, name);
  const before = await lstat(path);
  if (!before.isFile() || before.nlink !== 1 || before.size > 1048576 || (await realpath(path)) !== path)
    throw Error('File is not eligible');
  const handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const info = await handle.stat();
    if (
      !info.isFile() ||
      info.nlink !== 1 ||
      info.ino !== before.ino ||
      info.dev !== before.dev ||
      info.size !== before.size ||
      (await realpath(path)) !== path
    )
      throw Error('File changed');
    const buffer = Buffer.alloc(info.size + 1);
    let length = 0;
    while (length < buffer.length) {
      const { bytesRead } = await handle.read(buffer, length, buffer.length - length, length);
      if (!bytesRead) break;
      length += bytesRead;
    }
    if (length !== info.size) throw Error('File changed');
    const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, length));
    if (text.includes('\0')) throw Error('Not text');
    return counts.parse({
      bytes: length,
      words: text.match(/\S+/gu)?.length ?? 0,
      lines: text ? text.split(/\r\n|\r|\n/).length : 0,
    });
  } finally {
    await handle.close();
  }
}
export async function pair(base: string, code: string) {
  const url = localOrSecure(base) + '/api/connect/device';
  let token = '';
  async function send(input: DeviceMessage) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token && { authorization: 'Bearer ' + token }) },
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify(deviceMessage.parse(input)),
    });
    if (!res.ok) throw Error('Device unavailable');
    const value = (await res.json()) as { job?: string | null; token?: string; capability?: string };
    if (value.job && value.capability !== 'text-count') throw Error('Unsupported device operation');
    return value;
  }
  const result = await send({ action: 'pair', code });
  if (!result.token || !/^[a-f0-9]{64}$/.test(result.token)) throw Error('Pairing failed');
  token = result.token;
  return async (folder: string, name: string, confirm: () => Promise<boolean>) => {
    const { job } = await send({ action: 'poll' });
    if (!job) return false;
    const accepted = await confirm();
    if ((await send({ action: 'check', job })).job !== job) return false;
    const result = accepted ? await inspectText(folder, name).catch(() => null) : null;
    if ((await send({ action: 'finish', job, result })).job !== job) throw Error('Operation cancelled');
    return !!result;
  };
}
