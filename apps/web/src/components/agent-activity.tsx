'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ComponentProps, type ReactNode } from 'react';
import { z } from 'zod';
import { workspaceMutationHeaders } from '@/lib/http-client';
import { AgentAvatar } from './agent-avatar';

const activity = z.array(z.object({ agentId: z.uuid(), thread: z.uuid().nullable() }));
type Active = z.infer<typeof activity>;
type Thread = { id: string; agent: string; running: boolean };
const Current = createContext<ReadonlySet<string>>(new Set());
const Track = createContext<(thread: Thread | null) => void>(() => {});

export function AgentActivity({ children, initial }: { children: ReactNode; initial: Active }) {
  const [thread, setThread] = useState<Thread | null>(null);
  const [work, change] = useState(initial);
  const track = useCallback((current: Thread | null) => {
    setThread(current);
    if (!current) return;
    change(previous => {
      const remaining = previous.filter(row => row.thread !== current.id);
      if (current.running) remaining.push({ agentId: current.agent, thread: current.id });
      return remaining;
    });
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    async function read() {
      if (document.hidden || pending || controller.signal.aborted) return;
      pending = true;
      try {
        const result = await fetch('/api/agents/activity', {
          cache: 'no-store',
          signal: controller.signal,
          headers: workspaceMutationHeaders(),
        });
        const list = result.ok ? activity.parse(await result.json()) : [];
        if (!controller.signal.aborted) change(list);
      } catch {
        if (!controller.signal.aborted) change([]);
      } finally {
        pending = false;
      }
    }
    const timer = window.setInterval(read, 12000);
    document.addEventListener('visibilitychange', read);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', read);
    };
  }, []);
  const active = useMemo(() => {
    const ids = new Set(work.filter((w) => w.thread !== thread?.id).map((w) => w.agentId));
    if (thread?.running) ids.add(thread.agent);
    return ids;
  }, [thread, work]);
  return (
    <Track.Provider value={track}>
      <Current.Provider value={active}>{children}</Current.Provider>
    </Track.Provider>
  );
}

export function useThreadActivity(id: string, agent: string, running: boolean, historical: boolean) {
  const track = useContext(Track);
  useEffect(() => {
    if (historical) return;
    track({ id, agent, running });
    return () => track(null);
  }, [track, id, agent, running, historical]);
}

export function ActivityAvatar(props: ComponentProps<typeof AgentAvatar>) {
  const active = useContext(Current).has(props.agentId);
  return <AgentAvatar {...props} motion={active ? 'working' : undefined} />;
}
