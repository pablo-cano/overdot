import { z } from 'zod';

export const noticeKinds=['completed','failed','approval','coding','automation'] as const;
export const noticeSettingsSchema=z.strictObject({completed:z.boolean(),failed:z.boolean(),approval:z.boolean(),coding:z.boolean(),automation:z.boolean()});
export type NoticeSettings=z.infer<typeof noticeSettingsSchema>;
export const defaultNoticeSettings:NoticeSettings={completed:true,failed:true,approval:true,coding:true,automation:true};
export const noticeSchema=z.strictObject({id:z.string().regex(/^(?:t:\d+|p:[a-f0-9-]{36})$/u),kind:z.enum(noticeKinds),taskId:z.uuid().nullable(),createdAt:z.iso.datetime()});
export const noticesSchema=z.array(noticeSchema).max(40);
export type WorkspaceNotice=z.infer<typeof noticeSchema>;

export const readinessServices=['openai','anthropic','google','xai','openrouter','brave','github','mcp','postgresql','stripe','storage','transcription','realtime','execution','notifications'] as const;
export const readinessState=z.enum(['off','needsConfiguration','configured','local','fixture','blocked']);
const readinessService=z.enum([...readinessServices,'voice']);
export const readinessObservation=z.strictObject({service:readinessService,state:readinessState,credential:z.enum(['present','missing','notRequired','notObserved']),detail:z.enum(['none','noCredential','disabledHere']).default('none')});
export type ReadinessObservation=z.infer<typeof readinessObservation>;
export type ReadinessService=ReadinessObservation['service'];
