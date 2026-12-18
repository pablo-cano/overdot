import { setTimeout as delay } from 'node:timers/promises';
import { allowedOpenAIModels, webResearchEnabled } from '@overdot/core/config';
import type { automationScheduler } from '@overdot/db/queue';
import { workerApiKey } from './runtime';

export async function runAutomationTriggers(advance: ReturnType<typeof automationScheduler>, signal: AbortSignal) {
  const liveReady = !!workerApiKey(), researchEnabled = webResearchEnabled();
  while (!signal.aborted) {
    let next = 850;
    try {
      if (await advance(allowedOpenAIModels, liveReady, researchEnabled)) next = 120;
    } catch {
      console.error(JSON.stringify({ event: 'automation_queue_unavailable' }));
      next = 2000;
    }
    await delay(next, undefined, { signal }).catch(() => undefined);
  }
}
