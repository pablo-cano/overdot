import { databaseUrl } from '@overdot/core/config';
import { connectDatabase } from '@overdot/db';
import { modelControl } from '@overdot/db/workspace';

if (process.env.OVERDOT_SETUP_ONLY === '1') throw new Error('Use the one-time Community setup flow.');
const name = process.argv[2];
if (!name || process.argv.length !== 3) throw new Error('Provide exactly one existing account name.');
const connection = connectDatabase(databaseUrl());
try {
  if (!await modelControl(connection.db).bootstrap(name)) {
    console.error('Bootstrap denied: account was ambiguous, missing or different from the existing operator.');
    process.exitCode = 1;
  } else console.log('The initial operator is configured.');
} finally { await connection.close(); }
