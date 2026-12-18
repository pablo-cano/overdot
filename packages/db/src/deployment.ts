import { constants } from 'node:fs';
import { lstat, open, realpath } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { deploymentFence, personalCommunity } from '@overdot/core/config';
import type { ClientBase } from 'pg';

export async function assertDatabaseTarget(client:Pick<ClientBase,'query'>,claim=deploymentFence()) {
  const {rows:[target]}=await client.query<{marker:boolean;name:string;personal:boolean}>("select to_regclass('overdot_installation.identity') is not null as marker,to_regclass('overdot_personal.object_v1') is not null as personal,current_database() as name");
  if (target?.personal !== personalCommunity()) throw new Error('Storage profile mismatch.');
  if (target?.personal) {
    await client.query('SET search_path = public, pg_catalog');
    const expected = process.env.OVERDOT_PERSONAL_ID;
    if (expected) {
      const row = expected.length === 64 ?
        (await client.query("SELECT encode(sha256(convert_to('legacy:' || account_id,'UTF8')),'hex') AS id FROM public.local_operator")).rows[0] :
        (await client.query('SELECT installation AS id FROM overdot_personal.identity_v1 WHERE singleton')).rows[0];
      if (row?.id !== expected) throw new Error('Personal installation identity mismatch.');
    }
  }
  if (target?.marker) {
    if (!claim.installation || claim.mode!=='cloud-development' || !/^overdot_cloud_dev_[a-f0-9]{12}$/u.test(target.name)) throw new Error('A different edition owns this database.');
    const {rows:[held]}=await client.query<{id:string;edition:string}>('select id,edition from overdot_installation.identity');
    if (held?.id!==claim.installation || held.edition!==claim.mode) throw new Error('Database installation identity does not match.');
    return;
  }
  if (claim.installation) throw new Error('The Cloud database identity is missing.');
  if (claim.fixture) {
    if (target?.name!==`overdot_test_${claim.fixture}`) throw new Error('A verification connection cannot use this database.');
    const {rows:[held]}=await client.query<{nonce:string}>('select nonce from verification_identity.run');
    if (held?.nonce!==claim.fixture) throw new Error('The disposable database identity does not match.');
  }
}

const marker='.overdot-environment';
async function readIdentity(path:string) {
  try {
    const fd=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
    try {
      const info=await fd.stat();
      if(!info.isFile() || info.uid!==process.getuid?.() || info.size!==65 || (info.mode&0o077)!==0) throw new Error('Invalid artifact installation marker.');
      return (await fd.readFile('utf8')).trim();
    } finally {await fd.close();}
  } catch (error) {
    if (error && typeof error==='object' && 'code' in error && error.code==='ENOENT') return undefined;
    throw error;
  }
}

export async function assertArtifactTarget(directory:string, expected=process.env.OVERDOT_DEPLOYMENT_ID) {
  const root=resolve(directory);
  const own=await readIdentity(join(root,marker));
  const parent=await readIdentity(join(dirname(root),marker));
  if (own || (expected ? expected!==parent || await realpath(root)!==root || !(await lstat(root)).isDirectory() : parent)) throw new Error('Artifact installation identity does not match.');
}
