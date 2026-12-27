import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { Client, type ClientConfig } from 'pg';
import { SetupFailure } from './connection';

const folder = fileURLToPath(new URL('../migrations', import.meta.url));
const migrations = () => readMigrationFiles({ migrationsFolder: folder });
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
type Mode = 'create' | 'connect' | 'bundled';
type Request = { mode: Mode; check?: boolean; code: string; expected?: string };

async function inspect(client: Client) {
  const { rows: [db] } = await client.query(`SELECT current_setting('server_version_num')::int AS version,
    to_regnamespace('overdot_installation') IS NOT NULL AS commercial,
    to_regclass('overdot_personal.object_v1') IS NOT NULL AS store,
    to_regclass('overdot_personal.identity_v1') IS NOT NULL AS identified,
    to_regclass('public.local_operator') IS NOT NULL AS operators,
    to_regclass('drizzle.__drizzle_migrations') IS NOT NULL AS journal,
    has_database_privilege(current_database(),'CREATE') AND has_schema_privilege('public','CREATE') AS provision,
    pg_is_in_recovery() OR current_setting('default_transaction_read_only') = 'on' AS replica`);
  if (db.version < 150000) throw new SetupFailure('version');
  if (db.replica || db.commercial) throw new SetupFailure('incompatible');
  if (!db.store) {
    if (db.operators || db.journal || db.identified) throw new SetupFailure('incompatible');
    const used = await client.query(`SELECT 1 FROM pg_namespace n WHERE
      n.nspname IN ('overdot_personal','drizzle') OR n.nspname='public' AND (
        EXISTS(SELECT FROM pg_class WHERE relnamespace=n.oid) OR
        EXISTS(SELECT FROM pg_proc WHERE pronamespace=n.oid) OR
        EXISTS(SELECT FROM pg_type WHERE typnamespace=n.oid)
      ) LIMIT 1`);
    if (used.rowCount) throw new SetupFailure('occupied');
    if (!db.provision) throw new SetupFailure('permissions');
    return { kind: 'empty' as const };
  }
  if (!db.operators || !db.journal) throw new SetupFailure('incompatible');
  const history = await client.query('SELECT hash,created_at FROM drizzle.__drizzle_migrations ORDER BY id');
  const entries = migrations();
  const previous = history.rows.length >= 55 && history.rows.length < entries.length && entries.length <= 78;
  if ((!previous && history.rows.length !== entries.length) || entries.slice(0,history.rows.length).some((entry,i) =>
    entry.hash !== history.rows[i].hash || entry.folderMillis !== Number(history.rows[i].created_at)))
    throw new SetupFailure('revision');
  const owner = (await client.query('SELECT account_id FROM public.local_operator LIMIT 2')).rows;
  if (owner.length > 1) throw new SetupFailure('incompatible');
  await client.query('SELECT id,scope,digest,payload FROM overdot_personal.object_v1 LIMIT 0');
  await client.query('SELECT t.id, a.sha256, u.email FROM public.task t, public.artifact a, public."user" u LIMIT 0');
  const { rows: [access] } = await client.query(`SELECT
    has_table_privilege('public.session','INSERT') AND has_table_privilege('public.task','UPDATE')
    AND has_table_privilege('overdot_personal.object_v1','INSERT') AS writable,
    EXISTS(SELECT FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') AND
      (has_table_privilege(oid,'public.account','SELECT') OR has_table_privilege(oid,'public.session','SELECT')
        OR has_table_privilege(oid,'overdot_personal.object_v1','SELECT'))) AS exposed`);
  if (!access.writable || access.exposed) throw new SetupFailure('permissions');
  const identity = db.identified ? (await client.query('SELECT installation, creator_digest FROM overdot_personal.identity_v1 WHERE singleton')).rows[0] : undefined;
  if (db.identified && !identity) throw new SetupFailure('incompatible');
  return { kind: 'existing' as const, previous, applied: history.rows.length, claimed: owner.length === 1,
    id: identity?.installation ?? (owner.length ? digest('legacy:' + owner[0].account_id) : undefined),
    creator: identity?.creator_digest };
}

async function provision(client: Client, code: string) {
  const id = randomUUID();
  await client.query(await readFile(folder + '/personal/0001_store.sql','utf8'));
  await client.query(await readFile(folder + '/personal/0002_identity.sql','utf8'));
  await client.query('INSERT INTO overdot_personal.identity_v1(installation,creator_digest) VALUES($1,$2)', [id, digest(code)]);
  await client.query('CREATE SCHEMA drizzle; CREATE TABLE drizzle.__drizzle_migrations(id serial PRIMARY KEY, hash text NOT NULL, created_at bigint)');
  await applyMigrations(client, 0);
  await protectTables(client);
  return id;
}

async function protectTables(client:Client, upgrade=false) {
  const roles = (await client.query("SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role')")).rows;
  const recipients = ['PUBLIC', ...roles.map(row => row.rolname)].join(',');
  if(upgrade){
    await client.query('REVOKE ALL ON TABLE public.account_view, public.conversation_start, public.dot_dictation, public.dot_transcription_service, public.worker_sample FROM '+recipients);
    return;
  }
  for (const type of ['TABLES', 'SEQUENCES', 'FUNCTIONS'])
    await client.query('REVOKE ALL ON ALL ' + type + ' IN SCHEMA public,drizzle,overdot_personal FROM ' + recipients);
  await client.query('REVOKE ALL ON SCHEMA drizzle,overdot_personal FROM ' + recipients);
}

async function applyMigrations(client: Client, offset: number) {
  for (const entry of migrations().slice(offset)) {
    for (const statement of entry.sql) await client.query(statement);
    await client.query('INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES($1,$2)', [entry.hash, entry.folderMillis]);
  }
}

export async function setupDatabase(config: ClientConfig, request: Request) {
  if (!['create','connect','bundled'].includes(request.mode) || !request.code || request.code.length < 32)
    throw new SetupFailure('invalid');
  const client = new Client({ ...config, connectionTimeoutMillis: 10000, statement_timeout: 30000 });
  await client.connect();
  try {
    const readOnly = request.check || request.mode === 'connect';
    await client.query(readOnly ? 'BEGIN READ ONLY' : 'BEGIN');
    await client.query('SET LOCAL search_path = public, pg_catalog');
    if (!readOnly) await client.query('SELECT pg_advisory_xact_lock(331322610, 1)');
    const state = await inspect(client);
    let id: string | undefined;
    if (state.kind === 'empty') {
      if (request.mode === 'connect' || request.expected) throw new SetupFailure('empty');
      if (!request.check) {
        id = await provision(client,request.code);
        await inspect(client);
      }
    } else {
      id = state.id;
      if (request.expected && request.expected !== id) throw new SetupFailure('identity');
      if (request.mode === 'connect' && !state.claimed) throw new SetupFailure('unclaimed');
      if (request.mode === 'create' && state.creator !== digest(request.code)) throw new SetupFailure('occupied');
      if (!state.claimed && state.creator && state.creator !== digest(request.code)) throw new SetupFailure('unclaimed');
      if (state.previous) {
        if (request.mode === 'connect' || state.creator !== digest(request.code)) throw new SetupFailure('revision');
        if (!request.check) {
          await applyMigrations(client, state.applied);
          await protectTables(client,true);
          await inspect(client);
        }
      }
    }
    await client.query('COMMIT');
    return { id, kind: state.kind };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { await client.end(); }
}
