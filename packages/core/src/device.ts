import { z } from 'zod';
export const deviceControl = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('register'),
    label: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .regex(/^[\p{L}\p{N} _.-]+$/u),
  }),
  z.strictObject({ action: z.literal('revoke'), device: z.uuid() }),
  z.strictObject({
    action: z.literal('assign'),
    device: z.uuid(),
    flow: z.uuid(),
    revision: z.int().nonnegative(),
  }),
  z.strictObject({ action: z.literal('cancel'), job: z.uuid() }),
]);
export const counts = z.strictObject({
  bytes: z.int().min(0).max(1048576),
  words: z.int().min(0).max(1048576),
  lines: z.int().min(0).max(1048577),
});
export const deviceMessage = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('pair'), code: z.string().regex(/^[0-9a-f]{32}$/) }),
  z.strictObject({ action: z.literal('poll') }),
  z.strictObject({ action: z.literal('check'), job: z.uuid() }),
  z.strictObject({ action: z.literal('finish'), job: z.uuid(), result: counts.nullable() }),
]);
export type DeviceMessage = z.infer<typeof deviceMessage>;
export type DeviceControl = z.infer<typeof deviceControl>;
