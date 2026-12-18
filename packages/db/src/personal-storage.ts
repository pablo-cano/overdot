import { databaseOptions } from './connection';
import { createHash } from 'node:crypto';
import { Pool } from 'pg';
import { artifactLimits, idSchema, type ArtifactStore } from '@overdot/core';
import { databaseUrl } from '@overdot/core/config';
import { assertDatabaseTarget } from './deployment';

const digest = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');
const capacity = 64 * 1024 * 1024;
let pool: Pool | undefined;

export function personalArtifactStore(probe = false): ArtifactStore {
  if (!pool) {
    pool = new Pool({ ...databaseOptions(databaseUrl()), max: 2, allowExitOnIdle: true, statement_timeout: 10000,
      connectionTimeoutMillis: 5000, onConnect: client => assertDatabaseTarget(client) });
    pool.on('error', () => console.error(JSON.stringify({ event: 'personal_store_unavailable' })));
  }
  const db = pool;
  function scope(id: string, owner?: string) {
    if (!idSchema.safeParse(id).success || !owner || !/^[A-Za-z0-9_-]{1,128}$/u.test(owner))
      throw new Error('Invalid object scope.');
    return digest('overdot-workspace-v1:' + owner);
  }
  return {
    async put(id, value, owner) {
      const tenant = scope(id, owner);
      if (!value.length || value.length > artifactLimits.bytes) throw new Error('Invalid object size.');
      const client = await db.connect();
      try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(331322610, 61)');
        const inserted = await client.query(
          'INSERT INTO overdot_personal.object_v1(id, scope, digest, payload) SELECT $1,$2,$3,$4 WHERE (SELECT COALESCE(sum(octet_length(payload)),0) FROM overdot_personal.object_v1) <= $5',
          [id, tenant, digest(value), value, capacity - value.length + (probe ? 32 : 0)]);
        if (!inserted.rowCount) throw new Error('Personal object capacity exceeded.');
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally { client.release(); }
    },
    async get(id, expected, owner) {
      if (!Number.isSafeInteger(expected) || expected < 1 || expected > artifactLimits.bytes) return undefined;
      const { rows: [row] } = await db.query<{ payload: Buffer; digest: string }>(
        'SELECT payload, digest FROM overdot_personal.object_v1 WHERE id=$1 AND scope=$2 AND octet_length(payload)=$3',
        [id, scope(id, owner), expected]);
      return row && digest(row.payload) === row.digest ? row.payload : undefined;
    },
    async remove(id, owner) {
      await db.query('DELETE FROM overdot_personal.object_v1 WHERE id=$1 AND scope=$2', [id, scope(id, owner)]);
    },
  };
}
