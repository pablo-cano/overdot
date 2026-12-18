'use client';

import { useEffect, useId, useMemo, useRef } from 'react';
import { defaultAgentAppearance, renderAvatarFrameSvg, renderAvatarSvg, type AgentAppearance } from '@overdot/core/appearance';
import { type AvatarCycle, sampleCycle } from '@/lib/avatar-cycle';
import { cn } from '@/lib/utils';

type Gaze = { x: number; y: number };

function draw(appearance: AgentAppearance, id: string, themed: boolean, time?: number, gaze?: Gaze) {
  const svg = renderAvatarSvg({ ...appearance, id, gaze, state: time === undefined ? 'idle' : undefined }, time);
  return themed ? svg.replaceAll('#171719', 'var(--theme-primary)').replaceAll('#ffffff', 'var(--theme-primary-foreground)') : svg;
}

export function AgentAvatar({ agentId, appearance, cycle, className, motion: movement, animated = false, paused = false }: {
  agentId: string;
  appearance?: AgentAppearance | null;
  cycle?: AvatarCycle;
  className?: string;
  motion?: 'welcome' | 'working';
  animated?: boolean;
  paused?: boolean;
}) {
  const id = useId();
  const host = useRef<HTMLSpanElement>(null);
  const value = useMemo(() => cycle?.poses[0] ?? appearance ?? defaultAgentAppearance(agentId), [agentId, appearance, cycle]);
  const playback = useRef({ value, elapsed: 0 });
  const themed = !appearance && !cycle;
  const markup = useMemo(() => ({ __html: draw(value, id, themed) }), [id, themed, value]);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const position = playback.current;
    if (position.value !== value) {
      position.value = value;
      position.elapsed = 0;
      element.innerHTML = markup.__html;
    }
    if ((!animated && !movement) || paused || !value.settings.animate) {
      if (!paused && position.elapsed > 0) {
        position.elapsed = 0;
        element.innerHTML = markup.__html;
      }
      return;
    }
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const pointer = window.matchMedia('(pointer: fine)');
    let inView = typeof IntersectionObserver === 'undefined';
    let frame = 0;
    let previousFrame: number | undefined;
    let gaze: Gaze = { x: 0, y: 0 };

    function updatePointer(event: PointerEvent) {
      if (!element || !frame || motion.matches || !pointer.matches) return;
      const bounds = element.getBoundingClientRect();
      const x = event.clientX - bounds.left - bounds.width / 2;
      const y = event.clientY - bounds.top - bounds.height / 2;
      const scale = Math.max(bounds.width, bounds.height, 100);
      gaze = Math.hypot(x, y) > 600 ? { x: 0, y: 0 } : { x: x / scale, y: y / scale };
    }

    function tick(now: number) {
      if (!element) return;
      if (previousFrame !== undefined && now - previousFrame < 1000 / (motion.matches ? 12 : 30)) {
        frame = requestAnimationFrame(tick);
        return;
      }
      if (previousFrame !== undefined) position.elapsed += (now - previousFrame) / 1000;
      previousFrame = now;
      if (cycle) {
        const { frame, color } = sampleCycle(cycle, position.elapsed, gaze, motion.matches);
        element.innerHTML = renderAvatarFrameSvg(frame, { id, color });
      } else {
        element.innerHTML = draw(value, id, themed, position.elapsed, gaze);
      }
      frame = requestAnimationFrame(tick);
    }

    function sync() {
      if (inView && !document.hidden && (cycle || !motion.matches)) {
        if (!frame) frame = requestAnimationFrame(tick);
      } else {
        cancelAnimationFrame(frame);
        frame = 0;
        previousFrame = undefined;
        if (!cycle && motion.matches && element) element.innerHTML = markup.__html;
      }
    }

    const observer = typeof IntersectionObserver === 'undefined' ? undefined : new IntersectionObserver(([entry]) => {
      inView = !!entry?.isIntersecting;
      sync();
    });
    observer?.observe(element);
    motion.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    if (value.settings.followPointer) window.addEventListener('pointermove', updatePointer, { passive: true });
    sync();
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      motion.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
      if (value.settings.followPointer) window.removeEventListener('pointermove', updatePointer);
    };
  }, [animated, cycle, id, markup, movement, paused, themed, value]);

  return <span ref={host} data-avatar-motion={value.settings.animate && !paused ? movement : undefined} data-blink={movement && value.settings.blink ? true : undefined} aria-hidden="true" className={cn('pointer-events-none inline-flex size-9 shrink-0 items-center justify-center [&>svg]:size-full [&>svg]:overflow-visible', className)} dangerouslySetInnerHTML={markup} />;
}
