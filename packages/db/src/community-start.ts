import { setTimeout as delay } from 'node:timers/promises';
import { databaseUrl, managedCommunity, migrationDatabaseUrl, webConfig } from '@overdot/core/config';
import { connectDatabase, assertDatabaseReady } from './database';
import { migrateDatabase } from './migrate';
import { configuredStore, checkStore } from './storage';

async function start() {
  const role = process.argv[2];
  if (!managedCommunity() || !['web', 'worker'].includes(role ?? ''))
    throw new Error('Invalid deployment mode.');
  if (role === 'web') webConfig();
  const db = connectDatabase(databaseUrl());
  try {
    for (let attempt = 1; attempt <= 10; attempt++) {
      let stage = 'migration';
      try {
        const connectOnly = process.env.OVERDOT_DATABASE_MODE === 'connect';
        if (!connectOnly) await migrateDatabase(migrationDatabaseUrl());
        stage = 'schema';
        await assertDatabaseReady(db.db);
        stage = 'storage';
        if (connectOnly) {
          if (!configuredStore()) throw new Error('Storage required.');
          const owner = await db.db.$client.query('SELECT account_id FROM public.local_operator LIMIT 1');
          if (!owner.rowCount) throw new Error('Installation has no owner.');
        } else await checkStore();
        console.info(JSON.stringify({ event: 'community_ready', role }));
        return;
      } catch {
        console.error(JSON.stringify({ event: 'community_not_ready', stage, attempt }));
        if (attempt === 10) throw new Error('Startup checks failed.');
        await delay(3000);
      }
    }
  } finally {
    await db.close();
  }
}
start().catch(() => {
  console.error(JSON.stringify({ event: 'community_start_failed' }));
  process.exitCode = 1;
});
