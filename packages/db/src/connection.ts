import { X509Certificate } from 'node:crypto';
import type { ClientConfig } from 'pg';

export class SetupFailure extends Error {}

export function externalConnection(input: string, ca?: string): ClientConfig {
  let url: URL;
  try { url = new URL(input); } catch { throw new SetupFailure('invalid'); }
  const host = url.hostname.replace(/^\[|\]$/gu, '');
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !host || !url.username || !url.password ||
      !/^\/[^/]+$/u.test(url.pathname) || url.hash || input.length > 8192 || /[\s\x00]/u.test(input))
    throw new SetupFailure('invalid');
  if (host.includes('-pooler.') || (host.endsWith('.supabase.com') || host.endsWith('.supabase.co')) && url.port === '6543')
    throw new SetupFailure('pooler');
  for (const [name, value] of url.searchParams) {
    if (url.searchParams.getAll(name).length !== 1 ||
        !(name === 'sslmode' && ['require', 'verify-full'].includes(value) ||
          name === 'channel_binding' && ['prefer', 'require'].includes(value)))
      throw new SetupFailure('invalid');
  }
  if (ca) {
    if (ca.length > 32000 || ca.includes('PRIVATE KEY')) throw new SetupFailure('tls');
    try { new X509Certificate(ca); } catch { throw new SetupFailure('tls'); }
  }
  try {
    const database = decodeURIComponent(url.pathname.slice(1));
    const user = decodeURIComponent(url.username);
    const password = decodeURIComponent(url.password);
    if ([database, user, password].some(value => value.includes('\0')) || host.includes('/') || Number(url.port || 5432) === 0)
      throw new Error();
    return {
      host, port: Number(url.port || 5432), database, user, password,
      ssl: { rejectUnauthorized: true, ...(ca ? {ca} : {}) },
      enableChannelBinding: true,
    };
  } catch { throw new SetupFailure('invalid'); }
}

export function databaseOptions(connectionString: string): ClientConfig {
  const mode = process.env.OVERDOT_DATABASE_MODE;
  if (mode === 'create' || mode === 'connect') return externalConnection(connectionString, process.env.OVERDOT_DATABASE_CA);
  if (mode && mode !== 'bundled') throw new SetupFailure('invalid');
  return { connectionString };
}
