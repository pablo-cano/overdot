import { closeSync, constants, fstatSync, openSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { GenerationProvider } from '@overdot/core';

export function generationCredential(provider: GenerationProvider, env = process.env) {
  const prefix = `OVERDOT_${provider.toUpperCase()}`;
  const file = env[`${prefix}_KEY_FILE`] || (provider !== 'openai' && env.OVERDOT_PROVIDER_KEY_DIRECTORY ? join(env.OVERDOT_PROVIDER_KEY_DIRECTORY, `${provider}.key`) : undefined);
  let value: string | undefined;
  let fd: number | undefined;
  try {
    if (file) {
      fd = openSync(file, constants.O_RDONLY | constants.O_NONBLOCK);
      const stat = fstatSync(fd);
      if (!stat.isFile() || stat.size > 8192) return undefined;
      value = readFileSync(fd, 'utf8').trim();
    } else value = env[`${prefix}_API_KEY`]?.trim();
    return value && /^[\x21-\x7e]{8,4096}$/u.test(value) ? value : undefined;
  } catch { return undefined; }
  finally { if (fd !== undefined) closeSync(fd); }
}
