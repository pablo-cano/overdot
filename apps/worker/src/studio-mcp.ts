import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { ProviderFailure } from '@overdot/agents';
import { rangeParameters, type PeriodChoice, type Connector } from '@overdot/core';
import { connectorProfiles, openMcp, sealMcp, validToken } from '@overdot/core/config';
import type { Database } from '@overdot/db';
import { profileQueue, effectQueue, connectorQueue, type ClaimedTask } from '@overdot/db/queue';

async function invoke(
  db: Database,
  owner: string,
  connection: Connector & { sealed: string | null },
  signal: AbortSignal,
  write?: { fingerprint: string; valid: () => Promise<boolean> },
) {
  const manual = connection.manual;
  const profile = manual
    ? { id: connection.profile, ...manual, tool: manual.tool ?? '' }
    : connectorProfiles(owner).find((x) => x.id === connection.profile);
  if (!profile) throw new Error('Unknown MCP profile');
  let secret;
  if (manual && profile.auth !== 'none') {
    if (!connection.sealed) throw new Error('Missing credential');
    secret = openMcp(owner, connection.id, manual, connection.sealed);
    if (manual.oauth)
      secret = await validToken(manual.url, secret, (next) =>
        connectorQueue(db).rotate(
          owner,
          connection,
          connection.sealed!,
          sealMcp(owner, connection.id, manual, next),
        ),
      );
  } else if (profile.auth !== 'none') {
    const root = process.env.OVERDOT_MCP_SECRET_DIRECTORY;
    if (!root?.startsWith('/')) throw new Error('No credential directory');
    const file = join(
      root,
      createHash('sha256')
        .update(JSON.stringify([owner, profile.id, profile.url]))
        .digest('hex') + '.key',
    );
    const stat = statSync(file);
    if (!stat.isFile() || stat.size > 4096 || (stat.mode & 0o077) !== 0)
      throw new Error('Credential unavailable');
    secret = readFileSync(file, 'utf8').trim();
    if (!secret || /[\r\n]/u.test(secret)) throw new Error('Invalid credential');
  }
  if (manual?.rest) {
    if (write) throw Error('Read only');
    const { readApi } = await import('./studio-api');
    return readApi(manual, secret, signal);
  }
  const { readMcp } = await import('@overdot/agents/remote-mcp');
  return readMcp(profile, connection, secret, signal, manual, write);
}

export async function checkConnectors(db: Database, signal: AbortSignal) {
  const queue = connectorQueue(db);
  let nextPurge = 0;
  while (!signal.aborted) {
    try {
      if (Date.now() > nextPurge) {
        await profileQueue(db).purge();
        nextPurge = Date.now() + 300000;
      }
      if (process.env.OVERDOT_MCP_WRITES === '1') {
        const effects = effectQueue(db);
        const write = await effects.claim();
        if (write) {
          const value = await invoke(db, write.owner, write.connection, signal, {
            fingerprint: write.fingerprint,
            valid: () => effects.valid(write.id),
          }).catch(() => undefined);
          await effects.settle(write.id, value?.reading);
        }
      }
      const observed = await queue.observe();
      if (observed) {
        const result = await invoke(db, observed.owner, observed, signal).catch(() => null);
        if (result?.reading) await queue.observed(observed, result.reading);
      }
      const job = await queue.claim();
      if (job) {
        let response;
        try {
          response = await invoke(db, job.owner, job, signal);
        } catch (error) {
          response = {
            failure:
              error instanceof Error && error.message === 'MCP authentication'
                ? 'authentication'
                : 'unavailable',
          };
        }
        await queue.settle(job.owner, job, response);
      }
    } catch {
      console.warn(JSON.stringify({ event: 'connector_check_unavailable' }));
    }
    await delay(1800, undefined, { signal }).catch(() => undefined);
  }
}

export function readForTask(db: Database) {
  const queue = connectorQueue(db);
  return async (task: ClaimedTask, signal: AbortSignal, period?: PeriodChoice) => {
    try {
      if (!task.connectorPin) throw new Error('Missing binding');
      const current = () => queue.authorized(task.ownerId, task.agentId, task.connectorPin!);
      const connection = await current();
      if (!connection) throw new Error('Connection unavailable');
      if (period && period !== 'configured') {
        if (!task.connectorPin.dynamic || !connection.manual?.dynamic || !connection.manual.parameters)
          throw Error('Range not authorized');
        connection.manual.parameters = rangeParameters(connection.manual.parameters, period);
      }
      const { reading } = await invoke(db, task.ownerId, connection, signal);
      if (!(await current())) throw new Error('Access revoked');
      return { reading };
    } catch {
      throw new ProviderFailure('tool_unavailable');
    }
  };
}
