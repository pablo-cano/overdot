import { serviceCapabilities } from '@overdot/core';
import { deploymentPolicy } from '@overdot/core/config';
import { sql } from 'drizzle-orm';
import type { Database } from './database';

export const capabilities=serviceCapabilities;
export type ServiceCapability=(typeof capabilities)[number];

export async function admitService(db:Pick<Database,'execute'>,scope:string,capability:ServiceCapability,identity:string,amount=1){
  if(!deploymentPolicy().commercial) return true;
  const {rows:[result]}=await db.execute<{allowed:boolean}>(sql`select debit_workspace_capability(${scope},${capability},${identity},${amount}::bigint) as allowed`);
  return result?.allowed===true;
}

export const usageMetrics=['model_request','input_tokens','output_tokens','cached_input_tokens','reasoning_tokens','worker_ms','coding_ms','tool_admission','search_query','source_fetch','artifact_received_bytes','artifact_removed_bytes','deliverable'] as const;
export const usageQualities=['reserved','observed','provider_reported'] as const;
export async function workspaceUsage(db:Database,scope:string,days:number){
  return db.transaction(async(tx)=>{
    const {rows:totals}=await tx.execute<{metric:(typeof usageMetrics)[number];quality:(typeof usageQualities)[number];total:string}>(sql`select metric,quality,sum(amount)::text as total from workspace_usage where owner_id=${scope}
      and observed_at >= statement_timestamp()-(${days}*interval '1 day') group by metric,quality order by metric,quality`);
    const {rows:limits}=await tx.execute<{capability:ServiceCapability;used:string;allowance:string;endsAt:string}>(sql`select capability,used::text,allowance::text,to_char(period_end at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') as "endsAt" from workspace_capability where owner_id=${scope} and period_start<=statement_timestamp() and period_end>statement_timestamp() order by capability`);
    return {days,totals,limits};
  },{isolationLevel:'repeatable read',accessMode:'read only'});
}
