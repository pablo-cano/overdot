import { createHash, randomBytes } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { DeviceControl, DeviceMessage } from '@overdot/core';
import type { Database } from './database';
import { lockWorkspaceManager } from './workspace-authority';
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
export async function connectView(db: Database, owner: string, actor: string, control?: DeviceControl) {
  return db.transaction(async (tx) => {
    if (!(await lockWorkspaceManager(tx, owner, actor))) return;
    let code: string | undefined;
    if (control) {
      if (control.action === 'register') {
        code = randomBytes(16).toString('hex');
        await tx.execute(
          sql`insert into paired_device(owner_id,actor,label,pairing) values(${owner},${actor},${control.label},${digest(code)})`,
        );
      } else if (control.action === 'revoke') {
        if (
          !(
            await tx.execute(
              sql`update paired_device set digest=null,pairing=null,revoked=now() where owner_id=${owner} and id=${control.device} and revoked is null`,
            )
          ).rowCount
        )
          return;
        await tx.execute(
          sql`update device_review set finished=now(),cancelled_by=${actor} where owner_id=${owner} and device=${control.device} and finished is null`,
        );
      } else if (control.action === 'cancel') {
        if (
          !(
            await tx.execute(
              sql`update device_review set finished=now(),cancelled_by=${actor} where owner_id=${owner} and id=${control.job} and finished is null`,
            )
          ).rowCount
        )
          return;
      } else {
        const [target] = (
          await tx.execute<{
            task: string;
          }>(sql`select w.current_task task from work_chain w join paired_device d on d.owner_id=w.owner_id
     where w.id=${control.flow} and w.owner_id=${owner} and w.status='waiting' and not w.held and w.revision=${control.revision}
     and coalesce(w.coordinator,w.owner_id)=${actor} and w.blueprint_id is not null
     and d.id=${control.device} and d.digest is not null and d.expires>now() and d.seen>now()-interval '45 seconds'
     for update of w,d`)
        ).rows;
        if (!target) return;
        const insert = await tx.execute(
          sql`insert into device_review(owner_id,actor,device,chain_id,task_id) values(${owner},${actor},${control.device},${control.flow},${target.task}) on conflict do nothing`,
        );
        if (!insert.rowCount) return;
        await tx.execute(
          sql`update work_chain set revision=revision+1 where id=${control.flow} and owner_id=${owner}`,
        );
      }
    }
    const devices = (
      await tx.execute<{ id: string; label: string; online: boolean; seen: string | null; expires: string }>(
        sql`select id,label,seen::text,expires::text,coalesce(seen>now()-interval '45 seconds',false) online from paired_device where owner_id=${owner} and revoked is null and expires>now() order by expires desc`,
      )
    ).rows;
    const jobs = (
      await tx.execute<{
        id: string;
        flow: string;
        task: string;
        label: string;
        state: 'waiting' | 'running' | 'done' | 'stopped';
        result: Extract<DeviceMessage, { action: 'finish' }>['result'];
      }>(
        sql`select j.id,j.chain_id flow,j.task_id task,d.label,j.result,case when j.finished is not null then case when j.result is not null then 'done' else 'stopped' end when j.claimed is null then 'waiting' else 'running' end state from device_review j join paired_device d on d.id=j.device and d.owner_id=j.owner_id where j.owner_id=${owner} order by j.finished is null desc,j.created_at desc limit 32`,
      )
    ).rows;
    const flows = (
      await tx.execute<{ id: string; revision: number; task: string; name: string }>(
        sql`select w.id,w.revision,w.current_task task,b.definition->>'name' as name from work_chain w join workflow_blueprint b on b.owner_id=w.owner_id and b.id=w.blueprint_id and b.revision=w.blueprint_revision where w.owner_id=${owner} and coalesce(w.coordinator,w.owner_id)=${actor} and w.status='waiting' and not w.held and not exists(select from device_review j where j.task_id=w.current_task and j.chain_id=w.id) order by w.created_at desc limit 32`,
      )
    ).rows;
    return { devices, jobs, flows, code };
  });
}
export async function deviceCall(db: Database, token: string, form: DeviceMessage) {
  return db.transaction(async (tx) => {
    if (form.action === 'pair') {
      const next = randomBytes(32).toString('hex');
      const [device] = (
        await tx.execute<{ id: string; owner: string; actor: string }>(
          sql`update paired_device set pairing=null,digest=${digest(next)},seen=now(),expires=now()+interval '1 hour' where pairing=${digest(form.code)} and expires>clock_timestamp() and revoked is null returning id,owner_id as owner,actor`,
        )
      ).rows;
      if (device && (await lockWorkspaceManager(tx, device.owner, device.actor)))
        return { token: next, id: device.id, capability: 'text-count' };
      return;
    }
    if (!/^[a-f0-9]{64}$/.test(token)) return;
    const [device] = (
      await tx.execute<{ id: string; owner: string; actor: string }>(
        sql`update paired_device set seen=now() where digest=${digest(token)} and expires>clock_timestamp() and revoked is null returning id,owner_id as owner,actor`,
      )
    ).rows;
    if (!device || !(await lockWorkspaceManager(tx, device.owner, device.actor))) return;
    const [job] = (
      await tx.execute<{
        id: string;
        actor: string;
        claimed: string | null;
      }>(sql`select j.id,j.actor,j.claimed::text from device_review j join work_chain w on j.chain_id=w.id and j.owner_id=w.owner_id and j.task_id=w.current_task
   where j.owner_id=${device.owner} and j.device=${device.id} and j.finished is null and w.status='waiting' and not w.held
   ${form.action === 'poll' ? sql`and j.claimed is null` : sql`and j.id=${form.job} and j.claimed is not null`}
   order by j.created_at limit 1 for update of j`)
    ).rows;
    if (!job || !(await lockWorkspaceManager(tx, device.owner, job.actor))) return { job: null };
    if (form.action === 'poll') await tx.execute(sql`update device_review set claimed=now() where id=${job.id}`);
    if (form.action === 'finish')
      await tx.execute(
        sql`update device_review set result=${form.result ? JSON.stringify(form.result) : null}::jsonb,finished=now() where id=${job.id}`,
      );
    return { job: job.id, capability: 'text-count' };
  });
}
