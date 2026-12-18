import { randomUUID } from 'node:crypto';
import { periodFields,connectorAction, type ApiError, type Connector, type ConnectorAction, type DiscoveredTool } from '@overdot/core';
import { connectorProfiles, sealMcp } from '@overdot/core/config';
import { sql } from 'drizzle-orm';
import type { Database } from './database';
import type { TaskTransaction } from './task-storage';
import { lockWorkspaceManager } from './workspace-authority';

type Config = Pick<Connector, 'name' | 'profile' | 'latitude' | 'longitude'>;
type Result = { id: string } | ApiError;
const available = (owner: string, profile: string) => connectorProfiles(owner).some((p) => p.id === profile);
const columns = sql`id,name,profile,manual,discovered,latitude,longitude,agent_id as "agentId",enabled,revision,state,tools,reading,failure,tested_at::text as "testedAt"`;

export async function insertConnector(tx: TaskTransaction, owner: string, id: string, data: Config) {
  if (!available(owner, data.profile)) return false;
  const { name, profile, latitude, longitude } = data;
  const result = await tx.execute(sql`insert into studio_connector(owner_id,id,name,profile,latitude,longitude)
    select ${owner},${id},${name},${profile},${latitude},${longitude} where (select count(*) from studio_connector where owner_id=${owner})<32`);
  return !!result.rowCount;
}

export function connectorRepository(db: Database, owner: string) {
  return {
    list: async () =>
      (await db.execute<Connector>(sql`select ${columns} from studio_connector where owner_id=${owner} order by name,id`))
        .rows,
    async change(actor: string, input: ConnectorAction, oauth=false): Promise<Result> {
      const form = connectorAction.safeParse(input);
      if (!form.success || form.data.action === 'analyze') return 'invalid';
      const action = form.data;
      return db.transaction(async (tx) => {
        if (!(await lockWorkspaceManager(tx, owner, actor))) return 'forbidden';
        await tx.execute(sql`select owner_id from workspace where owner_id=${owner} for no key update`);
        if (action.action === 'create') {
          const id = randomUUID();
          return (await insertConnector(tx, owner, id, action.config)) ? { id } : 'invalid';
        }
        if (action.action === 'connect'||action.action==='api') {
          const {name,credential}=action;
          const replace=action.action==='connect'?action.replace:undefined;
          const server=action.action==='api'?{rest:true,url:action.operation.url,transport:'http' as const,auth:credential?'bearer' as const:'none' as const,header:'x-api-key',tool:action.operation.tool,parameters:JSON.stringify(action.operation.query)}:oauth?{...action.server,oauth:true}:action.server;
          if (server.auth === 'none' ? !!credential : !credential) return 'invalid';
          const id = replace?.id ?? randomUUID();
          let sealed = null;
          if (credential) {
            try {
              sealed = sealMcp(owner, id, server, credential);
            } catch {
              return 'invalid';
            }
          }
          const created = replace
            ? await tx.execute(sql`update studio_connector set name=${name},manual=${JSON.stringify(server)}::jsonb,sealed_credential=${sealed},
            revision=revision+1,state='pending',enabled=false,agent_id=null,reading=null,failure=null,tools='[]',discovered='[]',requested_at=now(),tested_at=null
            where owner_id=${owner} and id=${id} and revision=${replace.revision} and manual is not null and state not in ('pending','testing')`)
            : await tx.execute(sql`insert into studio_connector(owner_id,id,name,profile,manual,sealed_credential,latitude,longitude,state,requested_at)
              select ${owner},${id},${name},'manual-url',${JSON.stringify(server)}::jsonb,${sealed},0,0,'pending',now()
              where (select count(*) from studio_connector where owner_id=${owner})<32`);
          return created.rowCount ? { id } : replace ? 'revisionConflict' : 'invalid';
        }
        const { id, revision } = action;
        const row = (
          await tx.execute<Connector>(
            sql`select ${columns} from studio_connector where owner_id=${owner} and id=${id} for update`,
          )
        ).rows[0];
        if (!row) return 'notFound';
        if (row.revision !== revision) return 'revisionConflict';
        const scope = sql`owner_id=${owner} and id=${id}`;
        if (action.action === 'remove') {
          await tx.execute(sql`delete from studio_connector where ${scope}`);
        } else if (action.action === 'probe') {
          if (!row.manual || !row.discovered.some((x) => x.readable && x.name === action.tool)) return 'invalid';
          if(action.dynamic&&!periodFields(action.parameters))return 'invalid';
          const fingerprint=row.discovered.find(x=>x.name===action.tool)?.fingerprint;
          const manual = { ...row.manual, tool: action.tool, parameters: action.parameters, fingerprint, dynamic:!!action.dynamic };
          const changed =
            await tx.execute(sql`update studio_connector set manual=${JSON.stringify(manual)}::jsonb,state='pending',enabled=false,agent_id=null,requested_at=now(),revision=revision+1,failure=null,reading=null
            where ${scope} and state in ('ready','failed')`);
          if (!changed.rowCount) return 'busy';
        } else if (action.action === 'test') {
          if (!row.manual && !available(owner, row.profile)) return 'invalid';
          const changed =
            await tx.execute(sql`update studio_connector set state='pending',requested_at=now(),revision=revision+1,failure=null,reading=null
            where ${scope} and state not in ('testing','pending') and (requested_at is null or requested_at < now()-interval '5 seconds')`);
          if (!changed.rowCount) return 'busy';
        } else {
          const { name, profile, latitude, longitude } = action.config;
          const reset = profile !== row.profile || latitude !== row.latitude || longitude !== row.longitude;
          if (
            (row.manual ? reset || (action.enabled && (!row.manual.tool || !row.reading)) : !available(owner, profile)) ||
            (action.enabled && (reset || row.state !== 'ready' || !action.agentId))
          )
            return 'invalid';
          if (
            action.agentId &&
            !(
              await tx.execute(
                sql`select id from agent where owner_id=${owner} and id=${action.agentId} and provider <> 'deterministic' for share`,
              )
            ).rowCount
          )
            return 'notFound';
          await tx.execute(sql`update studio_connector set name=${name},profile=${profile},latitude=${latitude},longitude=${longitude},
            agent_id=${action.agentId},enabled=${action.enabled},revision=revision+1
            ${reset || ['pending', 'testing'].includes(row.state) ? sql`,state='idle',tools='[]',tested_at=null,reading=null,failure=null` : sql.empty()} where ${scope}`);
        }
        return { id };
      });
    },
  };
}

export function connectorQueue(db: Database) {
  return {
    async rotate(owner:string,connection:Connector,prior:string,next:string){
      const changed=await db.execute(sql`update studio_connector set sealed_credential=${next} where id=${connection.id} and owner_id=${owner} and revision=${connection.revision} and sealed_credential=${prior}`);
      if(!changed.rowCount)throw Error('MCP authentication');
    },
    async observe(){
      return (await db.execute<Connector&{owner:string;token:string;sealed:string|null}>(sql`update studio_connector set poll_after=now()+interval '15 minutes',poll_token=gen_random_uuid()
        where (owner_id,id)=(select c.owner_id,c.id from studio_connector c where c.enabled and c.state='ready' and (c.poll_after is null or c.poll_after<=now()) and
        ((c.observe and exists(select from work_preference w where w.owner_id=c.owner_id and w.proactive)) or exists(select from studio_page p where p.connector=c.id and p.owner_id=c.owner_id and p.connector_revision=c.revision and p.auto_refresh))
        order by c.poll_after nulls first limit 1 for update of c skip locked)
        returning ${columns},owner_id as owner,poll_token token,sealed_credential as sealed`)).rows[0];
    },
    async observed(job:{id:string;owner:string;revision:number;token:string},reading:string){
      await db.execute(sql`update studio_connector c set reading=${reading},tested_at=now(),poll_token=null,
      noticed_at=case when observe and reading is distinct from ${reading} and (match_text is null or strpos(lower(${reading}),lower(match_text))>0)
      then now() else noticed_at end
      where owner_id=${job.owner} and id=${job.id} and revision=${job.revision} and enabled and state='ready' and poll_token=${job.token}
      and (observe or exists(select from studio_page p where p.connector=c.id and p.owner_id=c.owner_id and p.connector_revision=c.revision and p.auto_refresh))`);
    },
    async claim() {
      return (
        await db.execute<
          Connector & { owner: string; sealed: string | null }
        >(sql`update studio_connector set state='testing',requested_at=now(),revision=revision+1
        where (owner_id,id)=(select owner_id,id from studio_connector where state='pending' or (state='testing' and requested_at < now()-interval '60 seconds')
        order by requested_at limit 1 for update skip locked) returning owner_id as owner,sealed_credential as sealed,${columns}`)
      ).rows[0];
    },
    async settle(
      owner: string,
      connection: Connector,
      outcome: { tools: string[]; reading: string; discovered?: DiscoveredTool[] } | { failure: string },
    ) {
      const ok = 'reading' in outcome;
      await db.execute(sql`update studio_connector set state=${ok ? 'ready' : 'failed'},tools=${JSON.stringify(ok ? outcome.tools : [])}::jsonb,
        discovered=${ok ? sql`${JSON.stringify(outcome.discovered ?? [])}::jsonb` : sql`discovered`},
        tested_at=now(),reading=${ok ? outcome.reading : null},failure=${ok ? null : outcome.failure},enabled=enabled and ${ok},revision=revision+1
        where owner_id=${owner} and id=${connection.id} and revision=${connection.revision} and state='testing'`);
    },
    async authorized(owner: string, agentId: string, pin: { id: string; revision: number }) {
      return (
        await db.execute<
          Connector & { sealed: string | null }
        >(sql`select ${columns},sealed_credential as sealed from studio_connector where owner_id=${owner} and agent_id=${agentId}
        and id=${pin.id} and revision=${pin.revision} and enabled and state='ready'`)
      ).rows[0];
    },
  };
}
