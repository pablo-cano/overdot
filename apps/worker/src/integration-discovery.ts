import { setTimeout as delay } from 'node:timers/promises';
import { discoverControlledTools } from '@overdot/agents/controlled-mcp';
import type { integrationDiscovery } from '@overdot/db/queue';

export async function discoverIntegrations(discovery: ReturnType<typeof integrationDiscovery>, stop: AbortSignal) {
  while (!stop.aborted) {
    try {
      const target = await discovery.pending();
      if (target) {
        const valid = await discoverControlledTools(stop).then(() => true, () => false);
        if (!stop.aborted) await discovery.publish(target.id, target.revision, valid);
      }
    } catch { console.warn(JSON.stringify({ event: 'mcp_discovery_unavailable' })); }
    await delay(750, undefined, { signal: stop }).catch(() => undefined);
  }
}