import { readFile } from 'node:fs/promises';
import { Client } from 'pg';
import { databaseUrl, personalCommunity, webConfig } from '@overdot/core/config';
import { migrateDatabase } from './migrate';
import { checkStore } from './storage';
import { assertDatabaseReady, connectDatabase } from './database';

async function start() {
  if (!personalCommunity()) throw new Error('Personal profile required.');
  webConfig();
  const connectionString = databaseUrl();
  const client = new Client({ connectionString, connectionTimeoutMillis: 6000 });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(331322610, 1)');
    const { rows: [existing] } = await client.query("SELECT to_regclass('overdot_personal.object_v1') AS store");
    if (!existing.store) {
      const result = await client.query("SELECT 1 FROM pg_catalog.pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema') LIMIT 1");
      if (result.rowCount) throw new Error('A fresh personal database is required.');
      await client.query(await readFile(new URL('../migrations/personal/0001_store.sql', import.meta.url), 'utf8'));
    }
    await client.query('COMMIT');
  } finally { await client.end(); }
  await migrateDatabase(connectionString);
  const connection = connectDatabase(connectionString);
  try {
    await assertDatabaseReady(connection.db);
    await checkStore();
  } finally { await connection.close(); }
}

start().catch(() => {
  console.error(JSON.stringify({ event: 'personal_start_failed', check: 'origin, independent secrets, private database and storage' }));
  process.exitCode = 1;
});
