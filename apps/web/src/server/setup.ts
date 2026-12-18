import { timingSafeEqual } from 'node:crypto';
import { closeSync, constants, fstatSync, openSync, readFileSync } from 'node:fs';
import { deploymentPolicy, managedCommunity } from '@overdot/core/config';
import { modelControl } from '@overdot/db/workspace';
import { getDatabase } from './context';

function setupToken() {
  if (deploymentPolicy().commercial) return undefined;
  if (managedCommunity()) {
    const token = process.env.OVERDOT_SETUP_TOKEN;
    return token && /^[a-f0-9]{64}$/u.test(token) ? token : undefined;
  }
  const path = process.env.OVERDOT_SETUP_TOKEN_FILE;
  if (!path?.startsWith('/')) return undefined;
  let file: number | undefined;
  try {
    file = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
    const info = fstatSync(file);
    if (
      !info.isFile() ||
      info.size < 64 ||
      info.size > 66 ||
      (info.mode & 0o077) !== 0 ||
      info.uid !== process.getuid?.()
    )
      return undefined;
    const token = readFileSync(file, 'utf8').trim();
    return /^[a-f0-9]{64}$/u.test(token) ? token : undefined;
  } catch {
    return undefined;
  } finally {
    if (file !== undefined) closeSync(file);
  }
}

export async function setupAvailable() {
  return !!setupToken() && !(await modelControl(getDatabase()).hasOperator());
}

export function matchesSetupToken(value: string) {
  const token = setupToken();
  return !!token && /^[a-f0-9]{64}$/u.test(value) && timingSafeEqual(Buffer.from(token), Buffer.from(value));
}
