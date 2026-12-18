import { createHash } from 'node:crypto';

export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

function ordered(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(ordered);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, item]) => [key, ordered(item)]));
}

export const fingerprint = (label: string, value: unknown) => sha256(JSON.stringify([label, ordered(value)]));
export const candidateFingerprint = (baseline: string, changes: readonly { path: string; text: string | null }[]) =>
  fingerprint('overdot-candidate-v2', [baseline, [...changes].sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0)]);
