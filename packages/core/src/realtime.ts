import { localeSchema } from './locales';
import { z } from 'zod';

export const realtimeModels = ['gpt-realtime-2.1-mini', 'gpt-realtime-2.1'] as const;
export const realtimeModelSchema = z.enum(realtimeModels);
export type RealtimeModel = z.infer<typeof realtimeModelSchema>;

export const conversationSearchSchema=z.strictObject({query:z.string().trim().min(2).max(120).regex(/[\p{L}\p{N}]/u).refine((value)=>!/[\p{C}]/u.test(value))});
export const conversationMatchesSchema=z.array(z.strictObject({id:z.uuid(),title:z.string().max(512)})).max(40);

export const voiceLimits = { rate: 24000, lifetimeMs: 75000, inputSeconds: 54, outputSeconds: 18, frameBytes: 12000, responses: 3, global: 2, daily: 8, result: 4000 } as const;
export const voiceStartSchema = z.strictObject({ sessionId: z.uuid(), model: realtimeModelSchema, language: localeSchema });
export const voiceBindingSchema = z.strictObject({ workspaceId: z.string().min(1).max(128), actorId: z.string().min(1).max(128), loginId: z.string().min(1).max(128), conversationId: z.uuid() });
export type VoiceBinding = z.infer<typeof voiceBindingSchema>;
export const voiceOpenSchema = voiceStartSchema.extend(voiceBindingSchema.shape);
export type VoiceOpen = z.infer<typeof voiceOpenSchema>;
export const voiceActionSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('audio'), sequence: z.int().min(1).max(1300), pcm: z.string().min(4).max(16000).regex(/^[A-Za-z0-9+/]+={0,2}$/u).refine((value)=>value.length%4===0) }),
  z.strictObject({ type: z.literal('interrupt') }),
  z.strictObject({ type: z.literal('stop') }),
]);
export const voiceCommandSchema = z.strictObject({ ...voiceBindingSchema.shape, sessionId: z.uuid(), action: voiceActionSchema });
export type VoiceAction = z.infer<typeof voiceActionSchema>;
export const voiceEndSchema = z.enum(['stopped','expired','interrupted','unavailable','revoked','budget','invalidStream']);
export type VoiceEnd = z.infer<typeof voiceEndSchema>;
export const voiceEventSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('ready') }),
  z.strictObject({ type: z.literal('phase'), phase: z.enum(['listening','speaking','thinking','replying']) }),
  z.strictObject({ type: z.literal('audio'), pcm: z.string().min(4).max(65536) }),
  z.strictObject({ type: z.literal('cut') }),
  z.strictObject({ type: z.literal('inputPaused') }),
  z.strictObject({ type: z.literal('caption'), text: z.string().max(voiceLimits.result) }),
  z.strictObject({ type: z.literal('saved'), turnId: z.uuid(), prompt: z.string().max(voiceLimits.result) }),
  z.strictObject({ type: z.literal('end'), reason: voiceEndSchema }),
]);
export type VoiceEvent = z.infer<typeof voiceEventSchema>;

export function voicePcm(input: Float32Array, sampleRate: number) {
  if(!Number.isInteger(sampleRate) || sampleRate<16000 || sampleRate>192000 || input.length>sampleRate/4) throw new RangeError('Review the audio frame duration.');
  const ratio=sampleRate/voiceLimits.rate;
  const count=Math.floor(input.length/ratio);
  const bytes=new Uint8Array(count*2),view=new DataView(bytes.buffer);
  for(let i=0;i<count;i++){
    const begin=Math.floor(i*ratio), end=Math.max(begin+1,Math.floor((i+1)*ratio));
    let total=0;
    for(let n=begin;n<end;n++) total+=input[n]??0;
    const sample=Math.min(1,Math.max(-1,total/(end-begin)));
    view.setInt16(i*2,Math.round(sample*(sample<0?32768:32767)),true);
  }
  return bytes;
}
