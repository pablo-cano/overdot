import { createCipheriv, createDecipheriv, publicEncrypt, privateDecrypt, randomBytes } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import type { ManualServer } from './studio';

function key(privateKey: boolean) {
  const path = privateKey ? process.env.OVERDOT_MCP_PRIVATE_KEY_FILE : process.env.OVERDOT_MCP_PUBLIC_KEY_FILE;
  if (!path?.startsWith('/')) throw new Error('Missing MCP key');
  const file = statSync(path);
  if (!file.isFile() || file.size > 8192 || (privateKey && (file.mode & 0o077) !== 0)) throw new Error('Invalid MCP key');
  return { key: readFileSync(path), oaepHash: 'sha256' };
}

function binding(owner: string, id: string, s: ManualServer) {
  return Buffer.from(JSON.stringify([owner, id, s.url, s.transport, s.auth, s.header]));
}

export function sealMcp(owner: string, id: string, server: ManualServer, credential: string) {
  const session = randomBytes(32);
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', session, nonce);
  cipher.setAAD(binding(owner, id, server));
  const body = Buffer.concat([cipher.update(credential, 'utf8'), cipher.final()]);
  return [publicEncrypt(key(false), session), nonce, body, cipher.getAuthTag()]
    .map((part) => part.toString('base64'))
    .join('.');
}

export function openMcp(owner: string, id: string, server: ManualServer, record: string) {
  const [wrapped, nonce, body, tag] = record.split('.').map((part) => Buffer.from(part, 'base64'));
  if (!wrapped || nonce?.length !== 12 || !body || tag?.length !== 16) throw new Error('Invalid credential');
  const cipher = createDecipheriv('aes-256-gcm', privateDecrypt(key(true), wrapped), nonce);
  cipher.setAAD(binding(owner, id, server));
  cipher.setAuthTag(tag);
  return Buffer.concat([cipher.update(body), cipher.final()]).toString('utf8');
}
