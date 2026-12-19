import { databaseOptions } from './connection';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Client } from 'pg';
import { assertDatabaseTarget } from './deployment';

export async function migrateDatabase(connectionString: string) {
  if (process.env.OVERDOT_DATABASE_MODE === 'connect') throw new Error('Connected installations cannot migrate.');
  const client = new Client({ ...databaseOptions(connectionString), connectionTimeoutMillis: 5000 });
  await client.connect();
  try {
    await assertDatabaseTarget(client);
    await client.query('select pg_advisory_lock(331322610, 1)');
    await migrate(drizzle(client), { migrationsFolder: fileURLToPath(new URL('../migrations', import.meta.url)) });
  } finally {
    await client.end();
  }
}