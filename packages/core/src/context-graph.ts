import type { AgentAppearance } from './appearance';

export type MapFocus = { kind: 'project' | 'agent' | 'chat' | 'task'; id: string };
export type ContextNode = {
  key: string;
  kind: MapFocus['kind'] | 'skill' | 'memory' | 'file' | 'source';
  title: string | null;
  ref?: string;
  projectId?: string;
  version?: number;
  appearance?: AgentAppearance | null;
};
export type MapRelation =
  | 'member'
  | 'lead'
  | 'project'
  | 'agent'
  | 'active'
  | 'snapshot'
  | 'handoff'
  | 'child'
  | 'recall'
  | 'saved'
  | 'input'
  | 'output'
  | 'upload'
  | 'reference'
  | 'retrieved';
export type ContextGraph = {
  nodes: ContextNode[];
  links: { from: string; to: string; relation: MapRelation }[];
  initial: string;
};

import { z } from 'zod';
import type { KnowledgeReference } from './contracts';
export const contextPolicy = z
  .strictObject({
    project: z.uuid(),
    version: z.int().nonnegative(),
    limit: z.int().min(128).max(24000),
    rules: z
      .array(z.strictObject({ id: z.uuid(), version: z.int().positive(), mode: z.enum(['prefer', 'exclude']) }))
      .max(48),
  })
  .refine(
    (value) =>
      new Set(value.rules.map((r) => r.id)).size === value.rules.length &&
      value.rules.filter((r) => r.mode === 'prefer').length <= 3,
  );
export type ContextPolicy = z.infer<typeof contextPolicy>;
export function allocateReferences(matches: KnowledgeReference[], policy: ContextPolicy) {
  const selected: KnowledgeReference[] = [];
  const seen = new Set<string>(),
    titles = new Map<string, string>();
  const summary = {
    version: policy.version,
    sources: [] as { id: string; version: number; preferred: boolean }[],
    limit: policy.limit,
    used: 0,
    excluded: 0,
    duplicate: 0,
    overflow: 0,
    conflict: 0,
    stale: 0,
    preferred: 0,
    ranked: 0,
  };
  const normalize = (text: string) => text.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim();
  const rule = (item: KnowledgeReference) => policy.rules.find((r) => r.id === item.id);
  const priority = (item: KnowledgeReference) => Number(rule(item)?.mode === 'prefer');
  for (const item of [...matches].sort((a, b) => priority(b) - priority(a))) {
    const preference = rule(item);
    if (preference?.mode === 'exclude') {
      summary.excluded++;
      continue;
    }
    if (preference && preference.version !== item.version) {
      summary.stale++;
      continue;
    }
    const text = normalize(item.excerpt),
      title = normalize(item.title);
    if (!text || seen.has(text)) {
      summary.duplicate++;
      continue;
    }
    if (titles.has(title) && titles.get(title) !== text) summary.conflict++;
    titles.set(title, text);
    const bytes = new TextEncoder().encode(JSON.stringify(item)).length + 1;
    if (summary.used + bytes > policy.limit || selected.length === 7) {
      summary.overflow++;
      continue;
    }
    summary.used += bytes;
    if (preference) summary.preferred++;
    else summary.ranked++;
    seen.add(text);
    summary.sources.push({ id: item.id, version: item.version, preferred: !!preference });
    selected.push(item);
  }
  return { selected, summary };
}
export type SelectionSummary = ReturnType<typeof allocateReferences>['summary'];
