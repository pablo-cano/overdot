import { z } from 'zod';
import { suitableLesson } from './learning';

const plain = (limit: number) => z.string().trim().min(1).max(limit).refine(suitableLesson);
const topic = z.enum(['documents', 'research', 'periodic', 'software']);
const format = z.enum(['text', 'markdown']);
const shape = z.strictObject({
  review: z.boolean(),
  source: z.int().min(1).max(7).optional(),
  independent: z.boolean(),
  manual: z.boolean(),
});
const basic = z.strictObject({ topic, format, cap: z.int().min(1).max(48) });
const step = shape.extend({
  role: plain(60),
  prompt: plain(1200),
  expect: z.string().trim().max(120).refine(suitableLesson),
  skill: z.strictObject({ id: z.uuid(), version: z.int().positive() }).optional(),
});
function ordered(data: { steps: z.infer<typeof shape>[] }) {
  return data.steps.every((s, i) =>
    i === 0 ? !s.source && !s.independent && !s.review : !s.source || s.source <= i,
  );
}
export const blueprint = basic
  .extend({ name: plain(80), description: plain(300), steps: z.array(step).min(2).max(8) })
  .refine(ordered);
export type Blueprint = z.infer<typeof blueprint>;
export const blueprintExport = basic
  .extend({ version: z.literal(1), steps: z.array(shape).min(2).max(8) })
  .refine(ordered);
export function portableBlueprint(data: Blueprint) {
  return blueprintExport.parse({
    version: 1,
    topic: data.topic,
    format: data.format,
    cap: data.cap,
    steps: data.steps.map(({ source, review, independent, manual }) => ({ source, review, independent, manual })),
  });
}
export const saveBlueprint = z.strictObject({
  action: z.literal('saveBlueprint'),
  id: z.uuid(),
  revision: z.int().nonnegative(),
  definition: blueprint,
  source: z.uuid().optional(),
});
export const useBlueprint = z.strictObject({
  action: z.literal('useBlueprint'),quorum:z.union([z.literal(1),z.literal(2)]).optional(),
  id: z.uuid(),
  template: z.uuid(),
  revision: z.int().positive(),
  agents: z.array(z.uuid()).min(2).max(8),
  input: plain(1000),
  reviewId: z.uuid().optional(),
  confirm: z.literal(true),
});
export function blueprintSteps(template: Blueprint, agents: string[], input: string) {
  if (agents.length !== template.steps.length) return;
  return template.steps.map((s, i) => ({
    prompt: `${s.role} · ${s.prompt.replaceAll('$input', () => input)} [${template.format}]`,
    executor: agents[i]!,
    source: s.source,
    independent: s.independent,
    expect: s.expect || undefined,
    review: i > 0 && (s.review || s.manual),
  }));
}
