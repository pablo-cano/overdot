import { setTimeout as delay } from 'node:timers/promises';
import { allowedOpenAIModels, webResearchEnabled } from '@overdot/core/config';
import type { Database } from '@overdot/db';
import { evaluateTrial, deliverEvent, indexMemory, reviewMemory } from '@overdot/db/queue';
import { advanceFlow } from '@overdot/db/workspace';
import { workerApiKey } from './runtime';
export async function studioJobs(db: Database, signal: AbortSignal) {
  let sweep = 0;
  while (!signal.aborted) {
    let active = false;
    try {
      active = await deliverEvent(db, allowedOpenAIModels, !!workerApiKey(), webResearchEnabled());
    } catch {
      console.warn(JSON.stringify({ event: 'delivery_deferred' }));
    }
    try {
      if (await advanceFlow(db, allowedOpenAIModels)) active = true;
    } catch {
      console.warn(JSON.stringify({ event: 'flow_deferred' }));
    }
    if (Date.now() > sweep) {
      sweep = Date.now() + 10000;
      try {
        if (await reviewMemory(db)) sweep = Date.now() + 1500;
      } catch {
        console.warn(JSON.stringify({ event: 'consolidation_deferred' }));
      }
      try {
        if (await evaluateTrial(db)) sweep = Date.now() + 1500;
        if (await indexMemory(db)) sweep = Date.now() + 1500;
      } catch {
        console.warn(JSON.stringify({ event: 'vectors_deferred' }));
      }
    }
    await delay(active ? 200 : 1600, undefined, { signal }).catch(() => undefined);
  }
}
