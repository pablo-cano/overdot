import { billingSnapshotSchema, platformPanelSchema, platformRoleSchema, type BillingMutation, type PlatformPlan, type PlatformSection } from '@overdot/core';
import { deploymentPolicy } from '@overdot/core/config';
import { sql } from 'drizzle-orm';
import type { Database } from './database';

type Query=Pick<Database,'execute'>;
async function contract(db:Query) {
  if(!deploymentPolicy().commercial) return false;
  const {rows:[result]}=await db.execute<{installed:boolean}>(sql`select to_regprocedure('overdot_cloud.platform_role(text)') is not null as installed`);
  return result?.installed===true;
}

export async function platformRole(db:Query,actor:string){
  if(!await contract(db)) return undefined;
  const {rows:[result]}=await db.execute<{role:unknown}>(sql`select overdot_cloud.platform_role(${actor}) as role`);
  return platformRoleSchema.safeParse(result?.role).data;
}
export function platformRepository(db:Database,actor:string) {
  return {
    role:()=>platformRole(db,actor),
    async panel(section:PlatformSection,query:string){
      if(!await contract(db)) return undefined;
      const {rows:[result]}=await db.execute<{panel:unknown}>(sql`select overdot_cloud.platform_panel(${actor},${section},${query}) as panel`);
      return result?.panel?platformPanelSchema.parse(result.panel):undefined;
    },
    async claimAvailable(){
      if(!await contract(db)) return false;
      const {rows:[result]}=await db.execute<{available:boolean}>(sql`select overdot_cloud.bootstrap_available() as available`);
      return result?.available===true;
    },
    async claim(token:string){
      if(!await contract(db)) return false;
      const {rows:[result]}=await db.execute<{saved:boolean}>(sql`select overdot_cloud.claim_platform(${actor},${token}) as saved`);
      return result?.saved===true;
    },
    async definePlan(plan:PlatformPlan){
      if(!await contract(db)) return false;
      const {rows:[result]}=await db.execute<{saved:boolean}>(sql`select overdot_cloud.save_plan(${actor},${plan.code},${JSON.stringify(plan.allowances)}::jsonb,${plan.periodDays}) as saved`);
      return result?.saved===true;
    },
  };
}

export function billingRepository(db:Database,actor:string,scope:string) {
  return {
    async summary(){
      if(!await contract(db)) return undefined;
      const {rows:[result]}=await db.execute<{summary:unknown}>(sql`select overdot_cloud.billing_summary(${actor},${scope}) as summary`);
      return result?.summary?billingSnapshotSchema.parse(result.summary):undefined;
    },
    async mutate(action:BillingMutation){
      if(!await contract(db)) return 'notFound' as const;
      const {rows:[result]}=await db.execute<{saved:'saved'|'forbidden'|'invalid'|'notFound'|'idempotencyConflict'|'busy'}>(sql`select overdot_cloud.fixture_billing(${actor},${scope},${action.requestId}::uuid,${action.action},${action.plan??null}) as saved`);
      return result?.saved??'unexpected' as const;
    },
  };
}

export async function observeInstallationWorker(db:Query,instance:string) {
  await db.execute(sql`select overdot_cloud.worker_pulse(${instance})`);
  await db.execute(sql`select overdot_cloud.advance_fixture_billing()`);
}