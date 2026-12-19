import { hostname } from 'node:os';
import { writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { assertArtifactTarget, assertDatabaseReady, type Database } from '@overdot/db';
import { observeInstallationWorker } from '@overdot/db/queue';

export async function workerInstallationReady(db:Database,directory:string|undefined) {
  if(!directory) throw new Error('Cloud artifact storage is required.');
  await assertArtifactTarget(directory);
  await assertDatabaseReady(db);
}

export async function recordReadiness(db:Database,directory:string|undefined,signal:AbortSignal){
  while(!signal.aborted){
    try {
      await workerInstallationReady(db,directory);
      await observeInstallationWorker(db,hostname());
      await writeFile('/tmp/overdot-worker-ready','ready\n',{mode:0o600});
    } catch {console.warn(JSON.stringify({event:'worker_readiness_unavailable'}));}
    await delay(7000,undefined,{signal}).catch(()=>undefined);
  }
}

export async function serviceHeartbeat(db: Database, signal: AbortSignal) {
  while (!signal.aborted) {
    await assertDatabaseReady(db);
    if (process.connected) process.send?.('ready');
    await delay(5000, undefined, { signal }).catch(() => undefined);
  }
}
