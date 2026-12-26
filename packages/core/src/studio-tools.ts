import { validCriterion } from './verification';
import { z } from 'zod';
import { testCase, eventFields, conditions } from './workflows';
import { suitableLesson } from './learning';
const text = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((v) => !v.includes('\0'));
const revision = z.int32().positive();
export const widgets = ['tasks', 'memory', 'outcomes', 'connections'] as const;
export const caseSample=testCase.extend({
  category:text(60).refine(suitableLesson),evidence:text(480).refine(suitableLesson),
  skill:z.uuid().optional(),source:z.strictObject({id:z.uuid(),lane:z.enum(['task','turn'])}).optional(),
}).refine(value=>validCriterion(value.expected));
export const portableCase=z.strictObject({version:z.literal(1),sample:caseSample.refine(value=>!value.source&&!value.skill)});
export type CaseSample=z.infer<typeof caseSample>;
export const studioTool = z.discriminatedUnion('action', [
  z.strictObject({action:z.literal('saveCase'),id:z.uuid(),revision:z.int().min(0),agent:z.uuid(),project:z.uuid().optional(),sample:caseSample}),
  z.strictObject({action:z.literal('runCases'),id:z.uuid(),agent:z.uuid(),confirm:z.literal(true),parallelism:z.int().min(1).max(4).optional(),requestCap:z.int().min(1).max(48).optional(),cases:z.array(z.strictObject({id:z.uuid(),revision})).min(1).max(12).refine(rows=>new Set(rows.map(r=>r.id)).size===rows.length)}),
  z.strictObject({
    action: z.literal('observe'),
    id: z.uuid(),
    revision,
    observe: z.boolean(),
    match: text(100).refine(suitableLesson).optional(),
  }),
  z.strictObject({ action: z.literal('acknowledge'), id: z.uuid(), at: z.iso.datetime() }),
  z.strictObject({ action: z.literal('archiveSkill'), id: z.uuid(), revision, archive: z.boolean() }),
  z.strictObject({ action: z.literal('proactive'), enabled: z.boolean() }),
  z.strictObject({ action: z.literal('dismiss'), id: z.uuid() }),
  z.strictObject({
    action: z.literal('fallback'),
    agent: z.uuid(),
    primary: text(140),
    secondary: text(140).nullable(),
    secondaryProvider: z.enum(['openai', 'google', 'anthropic', 'xai', 'openrouter']).optional(),
  }),
  z.strictObject({
    action: z.literal('trial'),
    id: z.uuid(),
    skill: z.uuid(),
    revision: revision.min(2),
    agent: z.uuid(),
    prompt: text(1200).refine(suitableLesson),
    expected: text(300).refine(suitableLesson),
    forbidden: testCase.shape.forbidden,
    more: z.array(testCase).max(3).optional(),
    confirm: z.literal(true),
  }),
  z.strictObject({
    action: z.literal('trigger'),
    fields: eventFields.optional(),
    conditions: conditions.optional(),
    automation: z.uuid(),
    version: revision,
    event: z.enum(['webhook', 'completed', 'knowledge', 'off']),
  }),
  z.strictObject({
    action: z.literal('refreshPage'),
    id: z.uuid(),
    revision,
    connector: z.uuid(),
    sourceRevision: revision,
  }),
  z.strictObject({
    action: z.literal('page'),
    automatic: z.boolean().optional(),
    audience: z
      .array(z.strictObject({ account: text(120), data: z.boolean() }))
      .max(100)
      .optional(),
    feed: z.strictObject({ id: z.uuid(), revision }).optional(),
    previous: z.strictObject({ id: z.uuid(), revision }).optional(),
    project: z.uuid().optional(),
    title: text(80),
    body: z
      .string()
      .trim()
      .max(2500)
      .refine((v) => !v.includes('\0')),
    widgets: z
      .array(z.enum(widgets))
      .min(1)
      .max(4)
      .refine((a) => a.length === new Set(a).size),
  }),
  z.strictObject({ action: z.literal('remove'), id: z.uuid(), revision }),
]);
export type StudioTool = z.infer<typeof studioTool>;

export function importedMemories(input: string) {
  if (input.length > 2000000) return [];
  let items: unknown[];
  try {
    const raw = JSON.parse(input);
    const root = raw?.data ?? raw?.export ?? raw;
    const a =
      root?.memories ?? root?.memory?.entries ?? root?.memory ?? root?.saved_memories ?? root?.items ?? root;
    items = Array.isArray(a)
      ? a
      : typeof a === 'string'
        ? a.split('\n')
        : a && typeof a === 'object' && ('text' in a || 'content' in a || 'body' in a)
          ? [a]
          : [];
  } catch {
    if (/^\s*[{[]/u.test(input)) return [];
    items = input.split('\n');
  }
  const seen = new Set<string>();
  return items
    .flatMap((item) => {
      const obj = item as Record<string, unknown> | null;
      const value = typeof item === 'string' ? item : (obj?.body ?? obj?.memory ?? obj?.text ?? obj?.content);
      if (typeof value !== 'string' || (obj?.role && obj.role !== 'user')) return [];
      const body = value.trim().replace(/^[-*]\s+/u, '');
      const label = obj?.title ?? obj?.name;
      const title =
        typeof label === 'string'
          ? label.trim()
          : body
              .split('\n')[0]!
              .slice(0, 80)
              .replace(/\p{Cs}/gu, '');
      if (
        !body ||
        !title ||
        body.length > 2000 ||
        title.length > 100 ||
        !suitableLesson(title + ' ' + body) ||
        seen.has(body.normalize('NFKC').toLowerCase())
      )
        return [];
      seen.add(body.normalize('NFKC').toLowerCase());
      return [{ title, body }];
    })
    .slice(0, 200);
}
