'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

export function RefreshTaskList({ active, nextAt, board }: { active: boolean; board?: boolean; nextAt?: string }) {
  const router = useRouter();
  useEffect(() => {
    if (!active && !nextAt && !board) return;
    const refresh = () => { if (document.visibilityState === 'visible' && navigator.onLine) router.refresh(); };
    let interval: number | undefined;
    const start = () => { interval = window.setInterval(refresh, active ? 5000 : 20000); };
    let timer: number | undefined;
    const wait = () => {
      const remaining = Date.parse(nextAt ?? '') - Date.now();
      if (remaining > 0) timer = window.setTimeout(wait, Math.min(remaining, 86_400_000));
      else start();
    };
    if (active || board) start();
    else wait();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', refresh);
    return () => { window.removeEventListener('online',refresh); document.removeEventListener('visibilitychange', refresh); window.clearTimeout(timer); window.clearInterval(interval); };
  }, [router, active, nextAt, board]);
  return null;
}
