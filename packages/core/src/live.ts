import { z } from 'zod';
import { canonicalResearchUrl } from './research';
import { suitableLesson } from './learning';

const verifyPath = z
  .string()
  .max(200)
  .regex(/^\/(?!\/)[\w./~-]*(?:\/?\{id\})?$/u)
  .refine((v) => !v.includes('..') && !v.includes('//'))
  .optional();
const preview = z.object({
  target: z.string(),
  entries: z.array(z.tuple([z.string(), z.string()])),
  digest: z.string(),
  expires: z.number(),
  index: z.int(),
  expected: z.string(),
  verifyPath,
});
const pointer = { x: z.int().min(0).max(959), y: z.int().min(0).max(599) };
export const liveInput = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('preview'),
    verifyPath,
    index: z.int().min(0).max(9),
    expected: z.string().trim().min(2).max(100).refine(suitableLesson),
    values: z
      .record(
        z.string().regex(/^[A-Za-z][\w.-]{0,49}$/u),
        z
          .string()
          .max(360)
          .refine((v) => !v || suitableLesson(v)),
      )
      .refine((v) => Object.keys(v).length <= 24),
  }),
  z.strictObject({ type: z.literal('recheck') }),
  z.strictObject({ type: z.literal('approve'), digest: z.string().regex(/^[a-f0-9]{64}$/u) }),
  z.strictObject({
    type: z.literal('storeLogin'),
    username: z
      .string()
      .trim()
      .min(1)
      .max(240)
      .regex(/^[^\p{C}]+$/u),
    password: z
      .string()
      .min(1)
      .max(256)
      .regex(/^[^\p{C}]+$/u),
  }),
  z.strictObject({ type: z.literal('useLogin') }),
  z.strictObject({ type: z.literal('forgetLogin') }),
  z.strictObject({ type: z.literal('click'), ...pointer }),
  z.strictObject({ type: z.literal('key'), key: z.enum(['Enter', 'Tab', 'Backspace', 'PageDown', 'PageUp']) }),
  z.strictObject({ type: z.literal('insert'), text: z.string().min(1).max(256), password: z.boolean() }),
  z.strictObject({ type: z.literal('auto'), goal: z.string().trim().min(2).max(150).refine(suitableLesson) }),
  z.strictObject({ type: z.enum(['pause', 'save', 'login', 'manual', 'record', 'stop']) }),
]);
export const liveAction = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('open'),
    agent: z.uuid(),
    project: z.uuid().optional(),
    url: z.string().refine((v) => !!canonicalResearchUrl(v)),
    restore: z.boolean(),
    dynamic: z.boolean().optional(),
  }),
  z.strictObject({ action: z.literal('send'), id: z.uuid(), seq: z.int().nonnegative(), input: liveInput }),
  z.strictObject({ action: z.literal('poll') }),
  z.strictObject({ action: z.literal('close'), id: z.uuid() }),
]);
export type LiveAction = z.infer<typeof liveAction>;
export const liveFrame = z.object({
  operations: z.boolean().optional(),
  preview: preview.optional(),
  receipt: z
    .object({
      target: z.string(),
      check: z.string().optional(),
      ref: z.string().optional(),
      status: z.number(),
      state: z.enum(['verified', 'uncertain']),
    })
    .optional(),
  image: z.string(),
  dynamic: z.boolean().optional(),
  vault: z.boolean().optional(),
  path: z.string(),
  mode: z.enum(['manual', 'auto', 'login', 'record']),
  status: z.enum(['ready', 'blocked', 'saved', 'finished', 'restored', 'failed']),
  steps: z
    .array(z.object({ action: z.enum(['link', 'click', 'text', 'enter', 'scroll', 'tab']), label: z.string() }))
    .max(25),
});
export type LiveFrame = z.infer<typeof liveFrame>;
export const liveView = z.object({
  session: z
    .object({
      id: z.uuid(),
      seq: z.number(),
      busy: z.boolean(),
      origin: z.string(),
      frame: liveFrame.nullable(),
    })
    .nullable(),
});
