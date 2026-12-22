import { sql } from 'drizzle-orm';
import { wavSamples, type Locale } from '@overdot/core';
import type { Database } from './database';
import { lockWorkspaceManager } from './workspace-authority';
import { admitService } from './service-policy';

export async function dictationAvailable(db: Database, owner: string) {
  const { rowCount } = await db.execute(
    sql`select 1 from dot_transcription_service where owner_id=${owner} and available_until>clock_timestamp()`,
  );
  return !!rowCount;
}

export async function queueDictation(
  db: Database,
  owner: string,
  actor: string,
  id: string,
  language: Locale,
  audio: Buffer,
) {
  if (!wavSamples(audio)) return 'invalid';
  return db.transaction(async (tx) => {
    if (!(await lockWorkspaceManager(tx, owner, actor))) return 'forbidden';
    const { rowCount } = await tx.execute(sql`insert into dot_dictation(id,owner_id,actor_id,language,audio)
      select ${id},${owner},${actor},${language},${audio} from dot_transcription_service
      where owner_id=${owner} and available_until>clock_timestamp() on conflict do nothing`);
    return rowCount ? 'queued' : 'busy';
  });
}

export async function readDictation(db: Database, owner: string, actor: string, id: string, cancel: boolean) {
  const scope = sql`id=${id} and owner_id=${owner} and actor_id=${actor} and expires_at>clock_timestamp()`;
  if (cancel) {
    await db.execute(sql`delete from dot_dictation where ${scope}`);
    return { state: 'cancelled' };
  }
  const {
    rows: [result],
  } = await db.execute<{ state: string; transcript: string | null }>(
    sql`select state,transcript from dot_dictation where ${scope}`,
  );
  return result;
}

export async function publishDictation(db: Database, owners: readonly string[]) {
  await db.execute(sql`delete from dot_dictation where expires_at<=clock_timestamp()`);
  await db.execute(sql`delete from dot_transcription_service where available_until<=clock_timestamp()`);
  if (owners.length)
    await db.execute(sql`insert into dot_transcription_service(owner_id,available_until)
    select owner_id,clock_timestamp()+interval '60 seconds' from workspace where owner_id in (${sql.join(
      owners.map((id) => sql`${id}`),
      sql`,`,
    )})
    on conflict(owner_id) do update set available_until=excluded.available_until`);
}

export async function processDictation(
  db: Database,
  service: {
    permits: (owner: string) => boolean;
    run: (data: Uint8Array, language: Locale, signal: AbortSignal) => Promise<string>;
  },
  signal: AbortSignal,
) {
  const job = await db.transaction(async (tx) => {
    const {
      rows: [row],
    } = await tx.execute<{ id: string; owner: string; actor: string; language: Locale; audio: Buffer }>(sql`
      select id,owner_id as owner,actor_id as actor,language,audio from dot_dictation
      where state='queued' and expires_at>clock_timestamp()+interval '30 seconds'
      order by expires_at limit 1 for update skip locked`);
    if (!row) return;
    const ok =
      service.permits(row.owner) &&
      (await lockWorkspaceManager(tx, row.owner, row.actor)) &&
      (await admitService(tx, row.owner, 'model_request', `dictation:${row.id}`));
    await tx.execute(
      sql`update dot_dictation set audio=null,state=${ok ? 'running' : 'failed'} where id=${row.id}`,
    );
    return ok ? row : undefined;
  });
  if (!job) return;
  const text = await service.run(job.audio, job.language, signal).catch(() => '');
  await db.execute(sql`update dot_dictation set state=${text ? 'done' : 'failed'},transcript=${text || null}
    where id=${job.id} and owner_id=${job.owner} and actor_id=${job.actor} and state='running' and expires_at>clock_timestamp()`);
}
