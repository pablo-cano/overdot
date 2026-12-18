import { migrationDatabaseUrl } from '@overdot/core/config';
import { migrateDatabase } from './migrate';

try {
  await migrateDatabase(migrationDatabaseUrl());
  console.info(JSON.stringify({ event: 'migrations_applied' }));
} catch (error) {
  console.error(JSON.stringify({ event: 'migration_failed', kind: error instanceof Error ? error.name : 'Unknown' }));
  process.exitCode = 1;
}
