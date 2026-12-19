import { databaseUrl, personalCommunity, webConfig } from '@overdot/core/config';
import { databaseOptions, SetupFailure } from './connection';
import { setupDatabase } from './installation';
import { checkStore } from './storage';
import { assertDatabaseReady, connectDatabase } from './database';

async function start() {
  if (!personalCommunity()) throw new SetupFailure('invalid');
  webConfig();
  const url = databaseUrl();
  const mode = process.env.OVERDOT_DATABASE_MODE;
  if (mode !== 'create' && mode !== 'connect' && mode !== 'bundled') throw new SetupFailure('invalid');
  const result = await setupDatabase(databaseOptions(url), {
    mode, code: process.env.OVERDOT_OWNER_CODE!, expected: process.env.OVERDOT_PERSONAL_ID,
  });
  if (result.id) process.env.OVERDOT_PERSONAL_ID = result.id;
  const connection = connectDatabase(url);
  try {
    await assertDatabaseReady(connection.db);
    if (mode !== 'connect') await checkStore();
    if (process.send) process.send({ id: result.id });
  } finally { await connection.close(); }
}

start().catch(error => {
  console.error(JSON.stringify({ event: 'personal_start_failed', reason: error instanceof SetupFailure ? error.message : 'unavailable' }));
  process.exitCode = 1;
});
