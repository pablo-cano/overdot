import { canonicalResearchUrl, liveFrame, liveInput, type LiveAction, type LiveFrame } from '@overdot/core';
import { navigationAllowed } from '@overdot/core/config';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { Database } from './database';

function secret() {
  const key = Buffer.from(process.env.OVERDOT_CONTROL_KEY ?? '', 'base64');
  if (key.length !== 32) throw Error('Control disabled');
  return key;
}
function seal(binding: string, data: unknown) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', secret(), iv);
  cipher.setAAD(Buffer.from(binding));
  return Buffer.concat([iv, cipher.update(JSON.stringify(data)), cipher.final(), cipher.getAuthTag()]).toString(
    'base64',
  );
}
function open(binding: string, value: string): unknown {
  const bytes = Buffer.from(value, 'base64');
  const cipher = createDecipheriv('aes-256-gcm', secret(), bytes.subarray(0, 12));
  cipher.setAAD(Buffer.from(binding));
  cipher.setAuthTag(bytes.subarray(-16));
  return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(12, -16)), cipher.final()]).toString('utf8'));
}

type Session = { id: string; seq: number; origin: string; frame: string | null; busy: boolean };
const valid = sql`expires_at>now() and active_at>now()-interval '30 seconds' and exists(select 1 from session s where s.id=live_browser.login and s.user_id=live_browser.actor and s.expires_at>now())`;
export async function liveBrowser(db: Database, owner: string, actor: string, login: string, form: LiveAction) {
  if (actor !== owner || !process.env.OVERDOT_CONTROL_KEY || !navigationAllowed()) return 'forbidden' as const;
  const mine = sql`owner_id=${owner} and actor=${actor} and login=${login}`;
  if (form.action === 'close') {
    await db.execute(sql`with ended as (delete from live_browser where ${mine} and id=${form.id} returning id)
      update navigation_profile set lease_id=null,lease_until=null where lease_id in (select id from ended)`);
    return { session: null };
  }
  if (form.action === 'open') {
    const url = canonicalResearchUrl(form.url);
    if (!url || !navigationAllowed(url)) return 'invalid' as const;
    await db.execute(sql`delete from live_browser where actor=${actor} and not (${valid})`);
    const created =
      await db.execute(sql`insert into live_browser(owner_id,actor,login,agent_id,project_id,origin,address,restore,dynamic)
 select ${owner},${actor},${login},${form.agent},${form.project ?? null},${new URL(url).origin},${url},${form.restore},${!!form.dynamic}
 where exists(select 1 from agent where owner_id=${owner} and id=${form.agent})
 and ${form.project ? sql`exists(select 1 from project where owner_id=${owner} and id=${form.project})` : sql`true`}
 on conflict(actor) do nothing`);
    if (!created.rowCount) return 'busy' as const;
  }
  if (form.action === 'send') {
    const result =
      await db.execute(sql`update live_browser set command=${seal(form.id + ':' + (form.seq + 1), form.input)},seq=seq+1,active_at=now()
 where ${mine} and id=${form.id} and seq=${form.seq} and command is null and frame is not null and ${valid}`);
    if (!result.rowCount) return 'revisionConflict' as const;
  }
  const [s] = (
    await db.execute<Session>(sql`update live_browser set active_at=now() where ${mine} and ${valid}
 returning id,seq,origin,frame,command is not null as busy`)
  ).rows;
  return { session: s ? { ...s, frame: s.frame ? liveFrame.parse(open(s.id + ':frame', s.frame)) : null } : null };
}

export type LiveClaim = {
  id: string;
  owner: string;
  agent: string;
  project: string | null;
  origin: string;
  address: string;
  restore: boolean;
  dynamic?: boolean;
};
export function liveQueue(db: Database) {
  return {
    async claim() {
      await db.execute(sql`delete from live_browser where not (${valid})`);
      return (
        await db.execute<LiveClaim>(sql`update live_browser set started_at=now()
 where id=(select id from live_browser where started_at is null and ${valid} order by expires_at limit 1 for update skip locked)
 returning id,owner_id as owner,agent_id as agent,project_id as project,origin,address,restore,dynamic`)
      ).rows[0];
    },
    async vault(id: string, address: string, change?: string | null) {
      return db.transaction(async (tx) => {
        const [row] = (
          await tx.execute<{ owner: string; agent: string; project: string | null; origin: string }>(
            sql`select owner_id as owner,agent_id as agent,project_id as project,origin from live_browser where id=${id} and not dynamic and ${valid} for update`,
          )
        ).rows;
        if (
          !row ||
          !process.env.OVERDOT_LOGIN_URLS?.split(',').includes(address) ||
          new URL(address).origin !== row.origin
        )
          throw Error('Login disabled');
        const match = sql`owner_id=${row.owner} and agent_id=${row.agent} and project_id is not distinct from ${row.project}::uuid and address=${address}`;
        if (change === null) await tx.execute(sql`delete from site_vault where ${match}`);
        else if (change)
          await tx.execute(sql`insert into site_vault(owner_id,agent_id,project_id,address,sealed) values(${row.owner},${row.agent},${row.project},${address},${change})
        on conflict(owner_id,agent_id,project_id,address) do update set id=excluded.id,sealed=excluded.sealed`);
        return (await tx.execute<{ sealed: string }>(sql`select sealed from site_vault where ${match}`)).rows[0]
          ?.sealed;
      });
    },
    async next(id: string) {
      const [row] = (
        await db.execute<{ seq: number; command: string | null }>(
          sql`select seq,command from live_browser where id=${id} and ${valid}`,
        )
      ).rows;
      return row
        ? { seq: row.seq, input: row.command ? liveInput.parse(open(id + ':' + row.seq, row.command)) : null }
        : null;
    },
    async authorizeOperation(id: string, owner: string, seq: number, target: string, digest: string) {
      const [row] = (
        await db.execute<{
          id: string;
        }>(sql`insert into action_receipt(owner_id,subject,seq,target,operation,digest,state)
      select owner_id,id,seq,${target},'POST',${digest},'uncertain' from live_browser
      where owner_id=${owner} and id=${id} and seq=${seq} and command is not null and ${valid}
      on conflict do nothing returning id`)
      ).rows;
      return row?.id;
    },
    async verifyOperation(receipt: string) {
      await db.execute(sql`update action_receipt set state='verified' where id=${receipt}`);
    },
    async publish(id: string, seq: number, frame: LiveFrame) {
      await db.execute(
        sql`update live_browser set frame=${seal(id + ':frame', frame)},command=null where id=${id} and seq=${seq} and ${valid}`,
      );
    },
    async finish(id: string) {
      await db.execute(sql`delete from live_browser where id=${id}`);
    },
    async lease(id: string) {
      const [profile] = (
        await db.execute<{
          sealed: string | null;
        }>(sql`insert into navigation_profile(owner_id,actor,agent_id,project,origin,lease_id,lease_until)
 select owner_id,actor,agent_id,coalesce(project_id::text,''),origin,id,expires_at from live_browser where id=${id} and ${valid}
 on conflict(owner_id,actor,agent_id,project,origin) do update set lease_id=excluded.lease_id,lease_until=excluded.lease_until
 where navigation_profile.lease_until is null or navigation_profile.lease_until<now()
 returning case when expires_at>now() then sealed end as sealed`)
      ).rows;
      return profile;
    },
    async save(id: string, sealed: string) {
      const updated =
        await db.execute(sql`update navigation_profile set sealed=${sealed},expires_at=now()+interval '8 hours'
 where lease_id=${id} and lease_until>now() and exists(select 1 from live_browser where id=${id} and ${valid})`);
      return !!updated.rowCount;
    },
  };
}
