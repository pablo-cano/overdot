'use client';

import { createContext, type ReactNode, useContext, useState } from 'react';
import type { ConversationLink } from './workspace-nav';

type ScrollPosition = { top: number; following: boolean };
const maxDrafts = 24;
const maxPositions = 48;
const maxPins = 8;

function remember<T>(map: Map<string, T>, key: string, value: T, limit: number) {
  map.delete(key);
  map.set(key, value);
  if (map.size > limit) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
}

const WorkspaceSession = createContext<{
  scope:string;
  editors: Map<string, unknown>;
  drafts: Map<string, unknown>;
  positions: Map<string, ScrollPosition>;
  pins: ConversationLink[];
  togglePin: (thread: ConversationLink) => void;
} | null>(null);

export function WorkspaceSessionProvider({ children,scope }: { scope:string;children: ReactNode }) {
  const [editors] = useState(() => new Map<string, unknown>());
  const [drafts] = useState(() => new Map<string, unknown>());
  const [positions] = useState(() => new Map<string, ScrollPosition>());
  const [pins, setPins] = useState<ConversationLink[]>([]);
  function togglePin(thread: ConversationLink) {
    setPins((current) => current.some(({ id }) => id === thread.id)
      ? current.filter(({ id }) => id !== thread.id)
      : [thread, ...current].slice(0, maxPins));
  }
  return <WorkspaceSession.Provider value={{ scope,drafts,editors, positions, pins, togglePin }}>{children}</WorkspaceSession.Provider>;
}

export function useWorkspaceSession() {
  const state = useContext(WorkspaceSession);
  if (!state) throw new Error('Workspace session is missing.');
  return state;
}

export function useWorkspaceDraft<T>(key: string, empty: T) {
  const { drafts } = useWorkspaceSession();
  const read = () => (drafts.get(key) as T | undefined) ?? empty;
  const [draft, setDraft] = useState(read);
  function update(change: (current: T) => T) {
    const value = change(read());
    remember(drafts, key, value, maxDrafts);
    setDraft(value);
  }
  return [draft, update] as const;
}

export function rememberScroll(map: Map<string, ScrollPosition>, key: string, value: ScrollPosition) {
  remember(map, key, value, maxPositions);
}
