'use client';

import { useEffect, useState } from 'react';
import { z } from 'zod';
import { post } from '@/lib/http-client';

const navigation = z.object({
  conversations: z.array(z.object({ id: z.uuid(), title: z.string(), agentId: z.uuid() })),
  projects: z.array(z.object({ id: z.uuid(), name: z.string(), members: z.array(z.uuid()) })),
  memberships: z.array(z.object({ id: z.uuid(), name: z.string(), agent: z.uuid() })),
});

export function useRecoveryNavigation(active: boolean, path: string) {
  const [data, set] = useState<z.infer<typeof navigation>>();
  useEffect(() => {
    if (!active) {
      set(undefined);
      return;
    }
    const controller = new AbortController();
    post('/api/dot/actions', { area: 'navigation' }, navigation, false, controller.signal).then((result) => {
      if (!controller.signal.aborted && 'data' in result) set(result.data);
    });
    return () => controller.abort();
  }, [active, path]);
  return active ? data : undefined;
}
