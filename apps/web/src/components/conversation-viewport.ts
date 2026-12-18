'use client';

import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { rememberScroll, useWorkspaceSession } from './workspace-session';

const wide = '(min-width: 1180px)';
function subscribe(notify: () => void) {
  const query = window.matchMedia(wide);
  query.addEventListener('change', notify);
  return () => query.removeEventListener('change', notify);
}
export function useInlineInspector() {
  return useSyncExternalStore(subscribe, () => window.matchMedia(wide).matches, () => false);
}

export function useTranscriptViewport(key: string, startAtLatest: boolean) {
  const { positions } = useWorkspaceSession();
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLOListElement>(null);
  const following = useRef(startAtLatest);
  const [atTail, setAtTail] = useState(true);

  function record() {
    const area = viewport.current;
    if (!area || area.clientHeight === 0) return;
    const tail = area.scrollHeight - area.clientHeight - area.scrollTop <= 24;
    following.current = tail;
    setAtTail(tail);
    rememberScroll(positions, key, { following: tail, top: area.scrollTop });
  }

  function latest() {
    const area = viewport.current;
    if (!area) return;
    area.scrollTop = area.scrollHeight;
    record();
  }

  useLayoutEffect(() => {
    const area = viewport.current;
    const list = content.current;
    if (!area || !list) return;
    const previous = positions.get(key);
    following.current = previous?.following ?? startAtLatest;
    area.scrollTop = following.current ? area.scrollHeight : previous?.top ?? 0;
    const target = document.getElementById(window.location.hash.slice(1));
    if (target && list.contains(target)) {
      area.scrollTop += target.getBoundingClientRect().top - area.getBoundingClientRect().top;
      following.current = false;
    }
    const observer = new ResizeObserver(() => {
      if (following.current) area.scrollTop = area.scrollHeight;
      else if (area.scrollHeight - area.clientHeight - area.scrollTop > 24) setAtTail(false);
    });
    observer.observe(area);
    observer.observe(list);
    return () => observer.disconnect();
  }, [key, positions, startAtLatest]);

  function reveal(target: HTMLElement) {
    const area = viewport.current;
    if (!area) return;
    area.scrollTop += target.getBoundingClientRect().top - area.getBoundingClientRect().top - 12;
    target.focus({ preventScroll: true });
    record();
  }

  return { viewport, content, atTail, record, latest, reveal };
}
