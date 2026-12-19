import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { lstat, mkdir, mkdtemp, readFile, realpath, rename, unlink, writeFile } from 'node:fs/promises';
import { userInfo } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const execute = promisify(execFile);

export async function assertPrivate(directory) {
  const stat = await lstat(directory);
  if (!stat.isDirectory() || process.platform !== 'win32' && (stat.uid !== process.getuid() || (stat.mode & 0o077)) || await realpath(directory) !== directory)
    throw Error('Unsafe profile directory');
}

export function localDatabase(runtime, profile, socket) {
  const bin = join(runtime, 'pgsql/usr/lib/postgresql/18/bin');
  const home = join(profile, 'store');
  const env = {
    PATH: '/usr/bin:/bin', HOME: socket, LC_ALL: 'C', PGUSER: 'overdot_admin', PGHOST: socket, PGPORT: '5432',
    LD_LIBRARY_PATH: join(runtime, 'pgsql/usr/lib/x86_64-linux-gnu'),
    PGCONNECT_TIMEOUT: '4', PGOPTIONS: '-c statement_timeout=5000',
  };
  let active;
  const command = async (name, ...args) =>
    (await execute(join(bin, name), args, { env, timeout: 60000, maxBuffer: 128 * 1024 })).stdout.trim();
  const sql = (statement) => command('psql', '-XAtq', '-v', 'ON_ERROR_STOP=1', '-d', 'overdot', '-c', statement);
  async function start(data) {
    const options = `-h '' -p 5432 -k ${socket} -c jit=off -c unix_socket_permissions=0700 -c shared_buffers=32MB -c max_connections=40`;
    try {
      await command('pg_ctl', '-D', data, '-l', join(socket, 'postgres.log'), '-o', options, '-w', '-t', '40', 'start');
      active = data;
    } catch (error) {
      if (existsSync(join(socket, '.s.PGSQL.5432'))) active = data;
      throw error;
    }
  }
  async function stop() {
    if (!active) return;
    if (existsSync(join(active, 'postmaster.pid')))
      await command('pg_ctl', '-D', active, '-m', 'fast', '-w', '-t', '45', 'stop');
    active = undefined;
  }
  async function initialize() {
    const owner = userInfo().username;
    if (!/^[a-zA-Z0-9_.-]+[$]?$/u.test(owner)) throw Error('Unsupported system account');
    const staging = await mkdtemp(join(profile, 'provision-'));
    const data = join(staging, 'postgres');
    await command('initdb', '-D', data, '--no-locale', '--encoding=UTF8', '-U', 'overdot_admin',
      '--auth-local=peer', '--auth-host=reject');
    await writeFile(join(data, 'pg_ident.conf'), `desktop ${owner} overdot_admin\ndesktop ${owner} overdot_app\n`);
    await writeFile(join(data, 'pg_hba.conf'), 'local all all peer map=desktop\n');
    await mkdir(join(staging, 'objects'), { mode: 0o700 });
    await start(data);
    try {
      await command('createdb', 'overdot');
      await sql('CREATE ROLE overdot_app LOGIN; ALTER DATABASE overdot OWNER TO overdot_app; REVOKE CONNECT ON DATABASE overdot FROM PUBLIC');
      const system = await sql('SELECT system_identifier FROM pg_control_system()');
      const id = randomBytes(32).toString('hex');
      await writeFile(join(staging, 'profile.json'), JSON.stringify({ version: 1, system, id }), { mode: 0o600 });
      await writeFile(join(staging, 'objects', '.desktop-profile'), id, { mode: 0o600 });
    } finally {
      await stop();
    }
    await rename(staging, home);
  }
  return {
    async open() {
      if (!existsSync(home)) await initialize();
      const data = join(home, 'postgres');
      const objects = join(home, 'objects');
      for (const dir of [home, data, objects]) await assertPrivate(dir);
      const identity = JSON.parse(await readFile(join(home, 'profile.json'), 'utf8'));
      if (identity.version !== 1 || !/^[a-f0-9]{64}$/u.test(identity.id) ||
        (await readFile(join(data, 'PG_VERSION'), 'utf8')).trim() !== '18' ||
        await readFile(join(objects, '.desktop-profile'), 'utf8') !== identity.id)
        throw Error('Incorrect profile');
      const info = await command('pg_controldata', data);
      if (info.match(/^Database system identifier:\s+(\d+)$/mu)?.[1] !== identity.system) throw Error('Incorrect cluster');
      await start(data);
      if (await sql('SELECT system_identifier FROM pg_control_system()') !== identity.system)
        throw Error('Cluster identity mismatch');
      const restored = join(home, '.restored');
      if (existsSync(restored)) {
        await sql('BEGIN; DELETE FROM session; DELETE FROM password_recovery; COMMIT');
        await unlink(restored);
      }
      return {
        OVERDOT_ARTIFACT_DIR: objects, OVERDOT_STORAGE: 'local', OVERDOT_COMMUNITY_COOKIE_ID: identity.id,
        OVERDOT_DATABASE_URL: `postgresql://overdot_app@localhost/overdot?host=${encodeURIComponent(socket)}`,
      };
    },
    async empty() {
      return await sql('SELECT NOT EXISTS(SELECT FROM "user")') === 't';
    },
    async busy() {
      return await sql("SELECT EXISTS(SELECT FROM task WHERE state IN ('running','cancel_requested') UNION ALL SELECT FROM conversation_turn WHERE state='running')") === 't';
    },
    stop,
  };
}
