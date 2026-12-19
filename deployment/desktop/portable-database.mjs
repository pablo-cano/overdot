import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rename, rm, unlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { assertPrivate } from './database.mjs';

const windows = process.platform === 'win32';
const token = () => randomBytes(32).toString('hex');

function freePort() {
  return new Promise((resolve,reject) => {
    const probe = createServer();
    probe.once('error',reject);
    probe.listen(0,'127.0.0.1',() => {
      const port = probe.address().port;
      probe.close(error => error ? reject(error) : resolve(port));
    });
  });
}

export function portableDatabase(runtime, profile, scratch) {
  const { Client } = createRequire(join(runtime,'worker/node_modules/@overdot/db/package.json'))('pg');
  const root = join(profile,'store');
  const bin = join(runtime,'pgsql/bin');
  let active, port, secret;
  const command = (name,...args) => new Promise((resolve,reject) => {
    const child = spawn(join(bin,name+(windows?'.exe':'')),args,{
      windowsHide:true, stdio:'ignore', timeout:name==='initdb'?180000:70000,
      env:{ ...process.env, HOME:scratch, LC_ALL:'C', PGCONNECT_TIMEOUT:'5' },
    });
    child.once('error',reject);
    child.once('exit',code => code===0 ? resolve() : reject(Error(name+' failed')));
  });
  async function sql(statement, database='overdot') {
    const client = new Client({host:'127.0.0.1',port,user:'overdot_admin',password:secret,database,
      connectionTimeoutMillis:5000,statement_timeout:5000});
    await client.connect();
    try { return (await client.query(statement)).rows?.[0]; }
    finally { await client.end(); }
  }
  async function start(data) {
    port = await freePort();
    const options = '-h 127.0.0.1 -p '+port+' -c jit=off -c shared_buffers=32MB -c max_connections=40'+(windows?'':" -c unix_socket_directories=''");
    await command('pg_ctl','-D',data,'-l',join(scratch,'postgres.log'),'-o',options,'-w','-t','50','start');
    active=data;
  }
  async function stop() {
    if(active && existsSync(join(active,'postmaster.pid')))
      await command('pg_ctl','-D',active,'-m','fast','-w','-t','45','stop');
    active=undefined;
  }
  async function initialize() {
    const stage = await mkdtemp(join(profile,'provision-'));
    const data = join(stage,'postgres');
    const passwordFile=join(scratch,'bootstrap');
    secret=token();
    const password=token(), id=token();
    try {
      await writeFile(passwordFile,secret+'\n',{flag:'wx',mode:0o600});
      try {
        await command('initdb','-D',data,'--no-locale','--encoding=UTF8','-U','overdot_admin',
          '--auth=scram-sha-256','--pwfile='+passwordFile);
      } finally { await unlink(passwordFile); }
      await writeFile(join(data,'pg_hba.conf'),'host all all 127.0.0.1/32 scram-sha-256\n');
      await mkdir(join(stage,'objects'),{mode:0o700});
      await start(data);
      try {
        await sql("CREATE ROLE overdot_app LOGIN PASSWORD '"+password+"'",'postgres');
        await sql('CREATE DATABASE overdot OWNER overdot_app','postgres');
        await sql('REVOKE CONNECT ON DATABASE overdot FROM PUBLIC');
        const {system} = await sql('SELECT system_identifier AS system FROM pg_control_system()');
        await writeFile(join(stage,'profile.json'),JSON.stringify({version:1,system,id,password,secret,platform:process.platform}),{mode:0o600});
        await writeFile(join(stage,'objects','.desktop-profile'),id,{mode:0o600});
      } finally { await stop(); }
      await rename(stage,root);
    } finally { if (!active) await rm(stage,{recursive:true,force:true}); }
  }
  return {
    async open(){
      if(!existsSync(root)) await initialize();
      const data=join(root,'postgres'),objects=join(root,'objects');
      for(const path of [root,data,objects]) await assertPrivate(path);
      const identity=JSON.parse(await readFile(join(root,'profile.json'),'utf8'));
      if(identity.platform!==process.platform || identity.version!==1 ||
          ![identity.id,identity.password,identity.secret].every(t=>/^[a-f0-9]{64}$/u.test(t)) ||
          (await readFile(join(data,'PG_VERSION'),'utf8')).trim()!=='18' ||
          await readFile(join(objects,'.desktop-profile'),'utf8')!==identity.id) throw Error('Profile mismatch');
      secret=identity.secret;
      await start(data);
      if ((await sql('SELECT system_identifier AS system FROM pg_control_system()')).system!==identity.system)
        throw Error('Cluster mismatch');
      const restored=join(root,'.restored');
      if(existsSync(restored)) {
        await sql('BEGIN; DELETE FROM session; DELETE FROM password_recovery; COMMIT');
        await unlink(restored);
      }
      return {OVERDOT_ARTIFACT_DIR:objects,OVERDOT_STORAGE:'local',OVERDOT_COMMUNITY_COOKIE_ID:identity.id,
        OVERDOT_DATABASE_URL:'postgresql://overdot_app:'+identity.password+'@127.0.0.1:'+port+'/overdot'};
    },
    async empty(){return (await sql('SELECT NOT EXISTS(SELECT FROM "user") AS empty')).empty;},
    async busy(){return (await sql("SELECT EXISTS(SELECT FROM task WHERE state IN ('running','cancel_requested') UNION ALL SELECT FROM conversation_turn WHERE state='running') AS busy")).busy;},
    stop,
  };
}
