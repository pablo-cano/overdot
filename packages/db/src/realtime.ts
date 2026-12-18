import { limits, permitsModel, usageSchema, voiceLimits, type CatalogModel, type ModelUsage, type VoiceOpen } from '@overdot/core';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Database } from './database';
import { effectiveAccountModels } from './model-control';
import { agents, conversations, turns, voiceSessions } from './schema';
import { admitService } from './service-policy';
import { wallTime, type TaskTransaction } from './task-storage';

const open = sql`${voiceSessions.finishedAt} is null and ${voiceSessions.expiresAt}>clock_timestamp()`;
export const voiceBusy = (conversationId:string) => sql`exists (select 1 from voice_session where conversation_id=${conversationId} and ${open})`;
const auth = (input:VoiceOpen)=>sql`workspace_actor_permits(${input.workspaceId},${input.actorId}) and exists(select 1 from "session" where id=${input.loginId} and user_id=${input.actorId} and expires_at>clock_timestamp())`;
const binding = (input:VoiceOpen)=>and(open,eq(voiceSessions.id,input.sessionId),eq(voiceSessions.ownerId,input.workspaceId),eq(voiceSessions.initiatorId,input.actorId),eq(voiceSessions.conversationId,input.conversationId),eq(voiceSessions.model,input.model));
const agent = { id:agents.id, provider:agents.provider, model:agents.model, reasoningEffort:agents.reasoningEffort, instructions:agents.instructions };
type Choice = { id:string; provider:string; model:string|null; reasoningEffort:string|null; instructions:string };
type Candidate = { input:VoiceOpen; choice:Choice };

async function authorized(db:Database|TaskTransaction,input:VoiceOpen,fallback:readonly CatalogModel[]){
  const [choice]=await db.select(agent).from(conversations).innerJoin(agents, and(eq(agents.id,conversations.agentId),eq(agents.ownerId,conversations.ownerId)))
    .where(and(eq(conversations.id,input.conversationId),eq(conversations.ownerId,input.workspaceId),auth(input)));
  if(choice?.provider!=='openai'||!choice.model||!permitsModel(choice,await effectiveAccountModels(db,input.workspaceId,fallback))) return undefined;
  return choice;
}

const matches=(current:Choice|undefined,choice:Choice)=>current?.id===choice.id&&current.provider===choice.provider&&current.model===choice.model&&current.reasoningEffort===choice.reasoningEffort&&current.instructions===choice.instructions;

export function realtimeRepository(db:Database){
  async function check(tx:TaskTransaction,claim:Candidate,fallback:readonly CatalogModel[]){
    const [row]=await tx.select().from(voiceSessions).where(binding(claim.input)).for('update');
    return row&&matches(await authorized(tx,claim.input,fallback),claim.choice)?row:undefined;
  }
  return {
    open:(input:VoiceOpen,fallback:readonly CatalogModel[])=>db.transaction(async(tx)=>{
      const {rows:[result]}=await tx.execute<{ok:boolean}>(sql`select pg_try_advisory_xact_lock(331322610,21) as ok`);
      if(!result?.ok)return 'busy' as const;
      const [thread]=await tx.select({id:conversations.id}).from(conversations).where(and(eq(conversations.id,input.conversationId),eq(conversations.ownerId,input.workspaceId))).for('update');
      if(!thread)return 'notFound' as const;
      const choice=await authorized(tx,input,fallback);
      if(!choice)return 'forbidden' as const;
      const [active]=await tx.select({id:turns.id}).from(turns).where(and(eq(turns.conversationId,thread.id),inArray(turns.state,['queued','running']))).limit(1);
      const {rows:[count]}=await tx.execute<{live:number; for_owner:number; today:number; replay:boolean}>(sql`select count(*) filter(where ${open})::int as live,
        count(*) filter(where ${open} and owner_id=${input.workspaceId})::int as for_owner,
        count(*) filter(where owner_id=${input.workspaceId} and started_at>clock_timestamp()-interval '24 hours')::int as today,
        coalesce(bool_or(id=${input.sessionId}),false) as replay from voice_session
        where id=${input.sessionId} or ${open} or (owner_id=${input.workspaceId} and started_at>clock_timestamp()-interval '24 hours')`);
      if(active||!count||count.replay||count.for_owner||count.today>=voiceLimits.daily||count.live>=voiceLimits.global)return 'busy' as const;
      if(!await admitService(tx,input.workspaceId,'model_request',`voice:${input.sessionId}:session`))return 'forbidden' as const;
      await tx.insert(voiceSessions).values({id:input.sessionId,ownerId:input.workspaceId,conversationId:thread.id,initiatorId:input.actorId,model:input.model,locale:input.language,
        expiresAt:sql`statement_timestamp()+(${voiceLimits.lifetimeMs} * interval '1 millisecond')`});
      return {input,choice};
    }),
    async current(claim:Candidate,fallback:readonly CatalogModel[]){
      const [alive]=await db.select({id:voiceSessions.id}).from(voiceSessions).where(binding(claim.input));
      return Boolean(alive&&matches(await authorized(db,claim.input,fallback),claim.choice));
    },
    reserve:(claim:Candidate,fallback:readonly CatalogModel[])=>db.transaction(async(tx)=>{
      const row=await check(tx,claim,fallback);
      if(!row||row.responses>=voiceLimits.responses||!await admitService(tx,row.ownerId,'model_request',`voice:${row.id}:response:${row.responses+1}`))return;
      const [reserved]=await tx.update(voiceSessions).set({responses:row.responses+1}).where(binding(claim.input)).returning({ordinal:voiceSessions.responses});
      return reserved?.ordinal;
    }),
    save:(claim:Candidate,ordinal:number,exchange:{prompt:string;reply:string;usage?:ModelUsage},fallback:readonly CatalogModel[])=>db.transaction(async(tx)=>{
      const row=await check(tx,claim,fallback);
      if(!row||ordinal!==row.responses||ordinal<=row.lastSaved)return;
      const prompt=exchange.prompt.replaceAll('\0','').trim().slice(0,limits.prompt),reply=exchange.reply.replaceAll('\0','').trim().slice(0,limits.reply);
      if(!prompt||!reply)return;
      const usage=usageSchema.safeParse(exchange.usage);
      const [turn]=await tx.insert(turns).values({conversationId:row.conversationId,initiatorId:row.initiatorId,voiceSessionId:row.id,prompt,reply,locale:row.locale,state:'completed',modelRequests:1,usage:usage.data,
        model:row.model,provider:'openai',startedAt:wallTime,finishedAt:wallTime}).returning({id:turns.id});
      await tx.update(voiceSessions).set({lastSaved:ordinal}).where(eq(voiceSessions.id,row.id));
      await tx.update(conversations).set({updatedAt:wallTime}).where(and(eq(conversations.id,row.conversationId),eq(conversations.ownerId,row.ownerId)));
      return turn?.id;
    }),
    close:(claim:Candidate)=>db.update(voiceSessions).set({finishedAt:wallTime}).where(and(binding(claim.input),sql`${voiceSessions.finishedAt} is null`)),
  };
}

export type RealtimeClaim=Candidate;
export type RealtimeRepository=ReturnType<typeof realtimeRepository>;
