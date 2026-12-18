import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { externalConnection } from '../../packages/db/src/connection.ts';
import { setupDatabase } from '../../packages/db/src/installation.ts';

process.umask(0o077);
const code = randomBytes(32).toString('hex');
const url = 'postgresql://test:test@db.invalid/overdot';
assert.equal(externalConnection(url + '?sslmode=require').ssl.rejectUnauthorized, true);
for (const unsafe of ['?sslmode=disable','?host=other.invalid','?sslcert=key','?sslmode=require&sslmode=require']) {
  assert.throws(() => externalConnection(url + unsafe), /invalid/u);
}
for (const pool of ['ep-test-pooler.region.neon.tech','test.pooler.supabase.com:6543']) {
  assert.throws(() => externalConnection(url.replace('db.invalid',pool)), /pooler/u);
}

const socket = mkdtempSync('/tmp/overdot-test-');
const data = join(socket,'pg');
const env = { PATH: process.env.PATH, LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH, HOME:socket, LC_ALL:'C' };
const run = (binary, ...args) => execFileSync(binary, args, { env, encoding:'utf8' }).trim();
const sql = (statement, db = 'postgres') => run('psql','-X','-v','ON_ERROR_STOP=1','-h',socket,'-p','5432','-U','postgres','-d',db,'-Atqc',statement);
const check = (database, mode, options = {}) => setupDatabase({ host: socket, port:5432, database, user:'app' }, {mode, code, ...options});
let started = false;
try {
  run('initdb','-U','postgres','-D',data,'-A','trust','-E','UTF8','--no-locale');
  run('pg_ctl','-D',data,'-l',join(socket,'test.log'),'-o',"-h '' -p 5432 -k " + socket + ' -c unix_socket_permissions=0700 -c jit=off','-w','start');
  started = true;
  sql('CREATE ROLE app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE; CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role');
  for (const name of ['occupied','dedicated','failed']) sql('CREATE DATABASE ' + name + ' OWNER app');
  sql('CREATE TABLE invoice (id integer); INSERT INTO invoice VALUES (7)','occupied');
  for (const mode of ['create','connect']) await assert.rejects(check('occupied',mode),/occupied/u);
  assert.equal(sql('SELECT id FROM invoice','occupied'),'7');
  sql('CREATE SCHEMA auth; CREATE TABLE auth.users(id int); CREATE SCHEMA storage; CREATE TABLE storage.objects(id int); ALTER DEFAULT PRIVILEGES FOR ROLE app IN SCHEMA public GRANT ALL ON TABLES TO anon,authenticated,service_role','dedicated');
  assert.equal((await check('dedicated','create',{ check:true })).kind,'empty');
  await assert.rejects(check('dedicated','connect'),/empty/u);
  assert.equal(sql("SELECT to_regnamespace('overdot_personal') IS NULL",'dedicated'),'t');
  const results = await Promise.all([check('dedicated','create'),check('dedicated','create')]);
  const id = results[0].id;
  assert.ok(id);
  assert.equal(id, results[1].id);
  await assert.rejects(check('dedicated','create',{ code:code + 'x' }),/occupied/u);
  await assert.rejects(check('dedicated','connect'),/unclaimed/u);
  await assert.rejects(check('dedicated','create',{ expected: 'different' }),/identity/u);
  assert.equal(sql("SELECT count(*) FROM information_schema.role_table_grants WHERE grantee IN ('anon','authenticated','service_role') AND table_schema='public'",'dedicated'),'0');
  sql("UPDATE drizzle.__drizzle_migrations SET hash='mismatch' WHERE id=1",'dedicated');
  await assert.rejects(check('dedicated','connect'),/revision/u);
  sql('REVOKE CREATE ON DATABASE failed FROM app; ALTER DATABASE failed OWNER TO postgres; GRANT CREATE ON SCHEMA public TO app','failed');
  await assert.rejects(check('failed','create'),/permissions/u);
  console.log('Private PostgreSQL checks passed for external endpoints, read-only inspection, creation races, grants, ownership, schema mismatch and foreign data.');
} finally {
  if (started) run('pg_ctl','-D',data,'-m','fast','-w','stop');
  rmSync(socket,{recursive:true,force:true});
}
