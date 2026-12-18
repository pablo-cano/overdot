import { z } from 'zod';
import { agentAppearanceSchema } from './appearance';

export const organizationLogo = agentAppearanceSchema.pick({shape:true,color:true}).extend({
  expression: agentAppearanceSchema.shape.settings.shape.expression,
});
export type OrganizationLogo = z.infer<typeof organizationLogo>;
const logo = organizationLogo.optional();

export const organizationRoles=['owner','admin','member'] as const;
export type OrganizationRole=(typeof organizationRoles)[number];
const assignable=z.enum(['admin','member']);
const account=z.string().regex(/^[A-Za-z0-9_-]{1,128}$/u).refine((value)=>!isOrganizationPrincipal(value));
const name=z.string().trim().min(1).max(80).refine((value)=>!/[\u0000-\u001f]/u.test(value));
export const organizationActionSchema=z.discriminatedUnion('action',[
  z.strictObject({action:z.literal('create'),name,logo}),
  z.strictObject({action:z.literal('rename'),organizationId:z.uuid(),name,logo}),
  z.strictObject({action:z.literal('invite'),organizationId:z.uuid(),accountId:account,role:assignable}),
  z.strictObject({action:z.literal('accept'),invitationId:z.uuid()}),
  z.strictObject({action:z.literal('cancel'),organizationId:z.uuid(),invitationId:z.uuid()}),
  z.strictObject({action:z.literal('role'),organizationId:z.uuid(),accountId:account,role:assignable}),
  z.strictObject({action:z.literal('remove'),organizationId:z.uuid(),accountId:account}),
]);
export const workspaceSelectionSchema=z.strictObject({organizationId:z.uuid().nullable()});
export type OrganizationAction=z.infer<typeof organizationActionSchema>;
export const isOrganizationPrincipal=(id:string)=>/^org_[a-f0-9-]{36}$/u.test(id);
export type WorkspaceAccess={actorId:string;ownerId:string;organizationId:null;role:'personal';name:null}|{actorId:string;ownerId:string;organizationId:string;role:OrganizationRole;name:string};
export const mayManage=(scope:WorkspaceAccess)=>scope.role!=='member';
export const personalWorkspace=(actorId:string):WorkspaceAccess=>({actorId,ownerId:actorId,organizationId:null,role:'personal',name:null});
export const organizationSummary=z.strictObject({id:z.uuid(),name,logo,role:z.enum(organizationRoles)});
export type OrganizationSummary=z.infer<typeof organizationSummary>;
