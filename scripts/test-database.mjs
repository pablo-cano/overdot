import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { connectDatabase, assertDatabaseReady } from '../packages/db/src/database.ts';
import { migrateDatabase } from '../packages/db/src/migrate.ts';

const postgres = 'postgres:18.7-bookworm@sha256:d010eedf02d9fddccef1645e12d6ea4154b2b412606e130bc2149740613fcbc0';

export async function withTestDatabase(run, prepare) {
  const nonce = randomBytes(16).toString('hex');
  const database = 'overdot_test_' + nonce;
  const password = randomBytes(32).toString('hex');
  const env = { ...process.env, POSTGRES_DB: database, POSTGRES_PASSWORD: randomBytes(32).toString('hex') };
  const docker = (args, input) => execFileSync('docker', args, {
    input, env, encoding: 'utf8', timeout: 120000, stdio: ['pipe', 'pipe', 'inherit'],
  }).trim();
  const root = await mkdtemp(join(tmpdir(), 'community-test-'));
  let connection;
  let id;
  try {
    id = docker(['run', '--detach', '--rm', '--publish', '127.0.0.1::5432', '-e', 'POSTGRES_DB', '-e', 'POSTGRES_PASSWORD', postgres]);
    const endpoint = docker(['port', id, '5432/tcp']);
    if (!/^127\.0\.0\.1:\d+$/.test(endpoint)) throw new Error('Expected a loopback port');
    for (let i = 0; ; i++) {
      try {
        docker(['exec', id, 'pg_isready', '-q', '-h', '127.0.0.1', '-U', 'postgres', '-d', database]);
        break;
      } catch (error) {
        if (i >= 80) throw error;
        await delay(500);
      }
    }
    docker(['exec', '-i', id, 'psql', '-X', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', database], `
      CREATE ROLE runner LOGIN PASSWORD '${password}';
      ALTER DATABASE ${database} OWNER TO runner;
      CREATE SCHEMA verification_identity;
      CREATE TABLE verification_identity.run(nonce text);
      INSERT INTO verification_identity.run VALUES ('${nonce}');
      GRANT USAGE ON SCHEMA verification_identity TO runner;
      GRANT SELECT ON verification_identity.run TO runner;
    `);
    for (const key of Object.keys(process.env)) if (key.startsWith('OVERDOT_')) delete process.env[key];
    const url = `postgresql://runner:${password}@${endpoint}/${database}`;
    Object.assign(process.env, {
      OVERDOT_DEPLOYMENT: 'community', OVERDOT_DATABASE_URL: url, OVERDOT_FIXTURE_DATABASE_ID: nonce,
      OVERDOT_APP_URL: 'http://127.0.0.1:3210', OVERDOT_AUTH_SECRET: randomBytes(32).toString('hex'),
      OVERDOT_STORAGE: 'local', OVERDOT_ARTIFACT_DIR: root,
    });
    if (prepare) await prepare(url, root);
    await migrateDatabase(url);
    connection = connectDatabase(url);
    const { db } = connection;
    const rows = async (text, args = []) => (await db.$client.query(text, args)).rows;
    const history = () => rows('select id, hash, created_at from drizzle.__drizzle_migrations order by id');
    const before = await history();
    await migrateDatabase(url);
    if (!before.length || JSON.stringify(before) !== JSON.stringify(await history())) throw new Error('Migration history changed');
    await assertDatabaseReady(db);
    const interruptConnections = async check => {
      const admin = statement => docker(['exec', '-i', id, 'psql', '-X', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres'], statement);
      admin(`alter database ${database} allow_connections false;
        select pg_terminate_backend(pid,5000) from pg_stat_activity where datname='${database}' and usename='runner';`);
      try {
        await check();
      } finally {
        admin(`alter database ${database} allow_connections true;`);
      }
      for (let i=0; ; i++) {
        try {
          await rows('select 1');
          if (db.$client.totalCount !== db.$client.idleCount || db.$client.waitingCount)
            throw new Error('Database connections not returned after interruption');
          break;
        } catch (error) {
          if (i>=8) throw error;
          await delay(100);
        }
      }
    };
    await run({ db, root, rows, url, interruptConnections });
  } finally {
    try {
      await connection?.close();
    } finally {
      if (id) docker(['rm', '-fv', id]);
      await rm(root, { recursive: true, force: true });
    }
  }
}
