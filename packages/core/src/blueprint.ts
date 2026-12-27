import {condition} from './conditions';
import {validCriterion} from './verification';
import { z } from 'zod';
import { suitableLesson } from './learning';

const plain = (limit: number) => z.string().trim().min(1).max(limit).refine(suitableLesson);
const topic = z.enum(['documents', 'research', 'periodic', 'software', 'support']);
const format = z.enum(['text', 'markdown']);
const shape = z.strictObject({
  review: z.boolean(),
  source: z.int().min(1).max(7).optional(),
  independent: z.boolean(),
  manual: z.boolean(),
});
const parameters = z
  .array(z.strictObject({ type: z.enum(['text', 'number', 'date']), required: z.boolean() }))
  .max(4)
  .optional();
export const parameterValues = z.array(z.string().max(200).refine(suitableLesson)).max(4).optional();
const basic = z.strictObject({ quorum: z.union([z.literal(1), z.literal(2)]).optional(), parameters, topic, format, cap: z.int().min(1).max(48) });
const step = shape.extend({
  alternative: plain(1200).optional(),
  condition:condition.optional(),
  when: plain(120).optional(),
  otherwise: plain(1200).optional(),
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
  .refine(ordered)
  .refine((d) =>
    d.steps.every(
      (s, i) =>
        validCriterion(s.expect,s.independent) && (i > 0 || (!s.when && !s.condition)) && !(s.when && s.condition) &&
        (!s.otherwise || s.when || s.condition) &&
        [...(s.prompt + ' ' + (s.otherwise ?? '') + ' ' + (s.alternative ?? '')).matchAll(/\$value(\d+)/g)].every(
          (m) => Number(m[1]) >= 1 && Number(m[1]) <= (d.parameters?.length ?? 0) && m[1]?.length === 1,
        ),
    ),
  );
export type Blueprint = z.infer<typeof blueprint>;
export const blueprintExport = basic
  .extend({ version: z.literal(1), steps: z.array(shape).min(2).max(8) })
  .refine(ordered);
export function portableBlueprint(data: Blueprint) {
  return blueprintExport.parse({
    version: 1,
    parameters: data.parameters,
    quorum: data.quorum,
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
  action: z.literal('useBlueprint'),
  quorum: z.union([z.literal(1), z.literal(2)]).optional(),
  id: z.uuid(),
  template: z.uuid(),
  revision: z.int().positive(),
  agents: z.array(z.uuid()).min(2).max(8),
  input: plain(1000),
  values: parameterValues,
  reviewId: z.uuid().optional(),
  confirm: z.literal(true),
});
export function blueprintSteps(template: Blueprint, agents: string[], input: string, values: string[] = []) {
  const params = template.parameters ?? [];
  if (
    values.length > params.length ||
    params.some((p, i) => {
      const value = values[i]?.trim() ?? '';
      if (!value) return p.required;
      if (p.type === 'number') return !/^-?\d+(?:\.\d+)?$/.test(value) || !Number.isFinite(Number(value));
      if (p.type === 'date')
        return (
          !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
          !Number.isFinite(Date.parse(value)) ||
          new Date(value).toISOString().slice(0, 10) !== value
        );
      return false;
    })
  )
    return;
  const render = (text: string) =>
    text.replace(/\$input|\$value([1-4])/g, (_, n) => (n ? (values[Number(n) - 1]?.trim() ?? '') : input));

  if (agents.length !== template.steps.length) return;
  return template.steps.map((s, i) => ({
    prompt: `${s.role} · ${render(s.prompt)} [${template.format}]`,
    alternative:s.alternative?render(s.alternative):undefined,
    condition:s.condition,
    when: s.when,
    otherwise: s.otherwise ? render(s.otherwise) : undefined,
    executor: agents[i]!,
    source: s.source,
    independent: s.independent,
    expect: s.expect || undefined,
    review: i > 0 && (s.review || s.manual),
  }));
}

const component=step.omit({skill:true}).extend({skillVersion:z.int().positive().optional()});
const payload=z.strictObject({
  version:z.literal(2), minimum:z.literal('0.9.25'), packageId:z.uuid(), revision:z.int().positive(),
  definition:blueprint.safeExtend({steps:z.array(component).min(2).max(8)}),
});
const envelope=z.strictObject({payload,sha256:z.string().regex(/^[a-f0-9]{64}$/)});
async function digest(item:z.infer<typeof payload>){
  const bytes=new TextEncoder().encode(JSON.stringify(item));
  if(bytes.length>64000||!suitableLesson(JSON.stringify(item.definition))||
    /[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/i.test(JSON.stringify(item.definition)))throw Error();
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}
export async function reviewedPackage(template:Blueprint,packageId:string,revision:number){
  const item=payload.parse({version:2,minimum:'0.9.25',packageId,revision,definition:{
    ...template,steps:template.steps.map(({skill,...fields})=>({...fields,skillVersion:skill?.version})),
  }});
  return {payload:item,sha256:await digest(item)};
}
export async function inspectPackage(value:unknown){
  const item=envelope.parse(value);
  if(await digest(item.payload)!==item.sha256)throw Error();
  const {definition,...metadata}=item.payload;
  const requirements=definition.steps.map(s=>s.skillVersion);
  const local=blueprint.parse({...definition,steps:definition.steps.map(({skillVersion,...fields})=>fields)});
  return {...metadata,requirements,local};
}
export const archiveBlueprint=z.strictObject({action:z.literal('archiveBlueprint'),id:z.uuid(),revision:z.int().positive()});
