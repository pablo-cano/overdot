'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

export function RefreshTaskList({ active, nextAt }: { active: boolean; nextAt?: string }) {
  const router = useRouter();
  useEffect(() => {
    if (!active && !nextAt) return;
    const refresh = () => { if (document.visibilityState === 'visible') router.refresh(); };
    let interval: number | undefined;
    const start = () => { interval = window.setInterval(refresh, 3500); };
    let timer: number | undefined;
    const wait = () => {
      const remaining = Date.parse(nextAt ?? '') - Date.now();
      if (remaining > 0) timer = window.setTimeout(wait, Math.min(remaining, 86_400_000));
      else start();
    };
    if (active) start();
    else wait();
    return () => { window.clearTimeout(timer); window.clearInterval(interval); };
  }, [router, active, nextAt]);
  return null;
}
