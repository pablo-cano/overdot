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
export type MapRelation = 'member' | 'lead' | 'project' | 'agent' | 'active' | 'snapshot' | 'handoff'
  | 'child' | 'recall' | 'saved' | 'input' | 'output' | 'upload' | 'reference' | 'retrieved';
export type ContextGraph = {
  nodes: ContextNode[];
  links: { from: string; to: string; relation: MapRelation }[];
  initial: string;
};
