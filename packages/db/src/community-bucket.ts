import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { signedObjectHeaders } from './object-storage';
import { checkStore } from './storage';

async function initialize() {
  const admin = JSON.parse(readFileSync('/run/secrets/bucket_admin', 'utf8'));
  const url = new URL('http://objects:8333/overdot');
  const hash = createHash('sha256').digest('hex');
  let ready = false;
  for (let attempt = 0; attempt < 55; attempt++) {
    try {
      if (!ready) {
        const result = await fetch(url, {
          method: 'PUT',
          headers: signedObjectHeaders('PUT', url, 'us-east-1', admin, hash, {}),
          redirect: 'error',
          signal: AbortSignal.timeout(2400),
        });
        await result.body?.cancel();
        ready = [200, 201, 409].includes(result.status);
      }
      if (ready) {
        await checkStore();
        console.info(JSON.stringify({ event: 'private_bucket_ready' }));
        return;
      }
    } catch {}
    await delay(1200);
  }
  throw new Error('Storage initialization failed.');
}

initialize().catch(() => {
  console.error(JSON.stringify({ event: 'private_bucket_unavailable' }));
  process.exitCode = 1;
});
