import { z } from 'zod';

export const codingCommit = z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/u);
export const codingAlias = z.string().regex(/^[a-z0-9][a-z0-9-]{0,57}$/u);
export const codingUuid = z.uuid();
export const codingSourcePath = z.string().regex(/^[a-zA-Z0-9._/-]{1,180}$/u).refine((value) => value.split('/').every((part) =>
  !!part && !['.', '..', '.git', '.pi', 'auth.json', 'credentials.json'].includes(part.toLowerCase()) && !part.toLowerCase().startsWith('.env')));
