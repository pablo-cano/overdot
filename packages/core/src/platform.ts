import { z } from 'zod';

export const platformSections=['overview','accounts','organizations','memberships','invitations','usage','plans','entitlements','subscriptions','execution','storage','workers','audit'] as const;
export const platformSectionSchema=z.enum(platformSections);
export type PlatformSection=z.infer<typeof platformSectionSchema>;
export const platformColumns=['metric','total','account','name','created','organization','owner','role','members','expires','state','scope','quality','plan','updated','ends','worker','lastSeen','actor','action','allowance','used'] as const;
export const platformPanelSchema=z.strictObject({columns:z.array(z.enum(platformColumns)).min(1).max(10),rows:z.array(z.array(z.union([z.string().max(512),z.number(),z.null()])).max(10)).max(50)}).refine(({columns,rows})=>rows.every((row)=>row.length===columns.length));
export const platformRoleSchema=z.enum(['operator','observer']);
export const serviceCapabilities=['model_request','search_query','public_source','artifact_bytes','generated_document'] as const;
export const planCodeSchema=z.string().regex(/^[a-z][a-z0-9_-]{1,39}$/u);
export const serviceAllowances=z.partialRecord(z.enum(serviceCapabilities),z.number().int().min(0).max(1_000_000_000_000));
export const platformPlanSchema=z.strictObject({code:planCodeSchema,allowances:serviceAllowances,periodDays:z.number().int().min(1).max(365)});
export const platformClaimSchema=z.strictObject({token:z.string().regex(/^[a-f0-9]{64}$/u)});
export type PlatformPlan=z.infer<typeof platformPlanSchema>;
export type PlatformPanel=z.infer<typeof platformPanelSchema>;

const billingStates=z.enum(['unlinked','incomplete','incomplete_expired','trialing','active','past_due','canceled','unpaid','paused']);
const billingAction=z.enum(['change','cancel','resume','failPayment','recover']);
export const billingMutationSchema=z.strictObject({requestId:z.uuid(),action:billingAction,plan:planCodeSchema.optional()}).refine(({action,plan})=>(action==='change')===!!plan);
export const billingSnapshotSchema=z.strictObject({
  plans:z.array(platformPlanSchema).max(48),
  subscription:z.strictObject({source:z.enum(['fixture','stripe']),state:billingStates,plan:planCodeSchema.nullable(),pendingPlan:planCodeSchema.nullable(),cancelAtEnd:z.boolean(),periodEnd:z.string().nullable()}).nullable(),
  history:z.array(z.strictObject({action:z.enum([...billingAction.options,'ended','renewed']),state:billingStates,at:z.string()})).max(20),checkoutReady:z.boolean(),portalReady:z.boolean(),
});
export type BillingMutation=z.infer<typeof billingMutationSchema>;
export type BillingSnapshot=z.infer<typeof billingSnapshotSchema>;
