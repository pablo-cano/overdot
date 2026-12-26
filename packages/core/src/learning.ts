import { z } from 'zod';

const clean = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((v) => !v.includes('\0'));
const kind = z.enum(['memory', 'skill']);
const fields = { kind, title: clean(60), body: clean(2000) };
export const suggestionSchema = z.strictObject({ ...fields, evidence: clean(600) });
export type Suggestion = z.infer<typeof suggestionSchema>;
export function groundedSuggestion(value: unknown, objective: string) {
  const parsed = suggestionSchema.safeParse(value);
  if (!parsed.success) return;
  const draft = parsed.data;
  if (
    draft.evidence.length < 6 ||
    !objective.includes(draft.evidence) ||
    !suitableLesson([draft.title, draft.body, draft.evidence].join(' '))
  )
    return;
  return draft;
}
export const lessonAction = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('list') }),
  z.strictObject({
    action: z.literal('rehearse'),
    ...fields,
    kind: z.literal('skill'),
    revision: z.int().positive(),
    request: z.uuid(),
    prompt: clean(1200),
    consent: z.literal(true),
  }),
  z.strictObject({ action: z.literal('suggest'), kind, correction: clean(1200).optional() }),
  z.strictObject({ action: z.literal('dismiss'), kind, revision: z.int().positive() }),
  z.strictObject({
    action: z.literal('approve'),
    ...fields,
    revision: z.int().positive(),
    replace: z.strictObject({ id: z.uuid(), version: z.int().positive() }).optional(),
  }),
]);
export type LessonAction = z.infer<typeof lessonAction>;
export const lessonPanel = z.object({
  lessons: z.array(
    z.object({
      kind,
      revision: z.int(),
      state: z.enum(['pending', 'approved', 'dismissed']),
      rehearsal: z.uuid().nullable().optional(),
      evidence: z.string(),
      title: z.string(),
      body: z.string(),
    }),
  ),
  options: z.array(z.object({ kind, id: z.uuid(), title: z.string(), version: z.int() })),
});
export type LessonPanel = z.infer<typeof lessonPanel>;

const sensitive =
  /(?:https?:\/\/|[\w.+-]+@[\w.-]+\.|(?:passw(?:or)?d|api[_ -]?key|token|bearer|contrase[ñn]a|secret|cookie|authorization|mot de passe|passwort|비밀번호)\s*[:= ]\s*\S+|(?:sk-|ghp_)[\w-]{12,}|\b[A-Za-z0-9_=-]{32,}\b)/iu;
export function suitableLesson(value: string) {
  return !sensitive.test(value) && !value.includes('\0');
}

export function draftLesson(input: {
  objective: string;
  reply: string;
  project: string;
  kind: 'memory' | 'skill';
  correction?: string;
  automatic?: boolean;
}) {
  const { kind, objective, reply, correction, automatic, project } = input;
  const sentences = objective
    .split(/(?<=[.!?。])\s+|\n+/u)
    .map((v) => v.trim())
    .filter(Boolean);
  const local =
    /\b(?:esta vez|solo hoy|just this once|only today|this time|cette fois|questa volta|diesmal)\b|이번만/iu;
  const durable =
    /\b(?:siempre|nunca|a partir de ahora|en adelante|recuerda|preferimos|debe[n]?|always|never|remember|from now on|we prefer|toujours|jamais|désormais|sempre|ricorda|immer|niemals)\b|항상|기억/iu;
  const rule = sentences.find((s) => !local.test(s) && durable.test(s));
  if (automatic && !rule) return;
  const titleOf = (s: string) =>
    s
      .replace(/\s+/gu, ' ')
      .trim()
      .slice(0, 60)
      .replace(/\p{Cs}/gu, '');
  if (kind === 'memory') {
    const body = (correction ?? rule ?? objective)
      .trim()
      .slice(0, 2000)
      .replace(/\p{Cs}/gu, '');
    return body && suitableLesson(body) ? { title: titleOf(body), body } : undefined;
  }
  const abstract = (v: string) => {
    const stripped = project
      ? v.replaceAll(new RegExp(project.replace(/[.*+?^{}$()|[\]\\]/gu, '\\$&'), 'giu'), '{{project}}')
      : v;
    return stripped
      .replace(/\b\d+(?:[.,:/-]\d+)*\b/gu, '{{value}}')
      .replace(
        /\b(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre|january|february|march|april|may|june|july|august|september|october|november|december)\b/giu,
        '{{period}}',
      );
  };
  const steps = reply
    .split('\n')
    .filter((line) => /^\s*(?:\d+[.)]|[-*])\s+\S/u.test(line))
    .map((s) => s.replace(/^\s*(?:\d+[.)]|[-*])\s+/u, ''))
    .filter((s) => suitableLesson(s) && s.length <= 260)
    .slice(0, 6);
  const parts = [correction, ...sentences.filter((s) => !durable.test(s) && !local.test(s)), ...steps]
    .filter((s): s is string => !!s && suitableLesson(s))
    .map(abstract);
  if (!parts.length) return;
  const body = [...new Set(parts)]
    .map((s, i) => i + 1 + '. ' + s)
    .join('\n')
    .slice(0, 2000)
    .replace(/\p{Cs}/gu, '');
  return { title: titleOf(parts[0]!), body };
}

export function caseChange(previous:boolean|null, current:boolean|null):'pass'|'fail'|'improved'|'regressed'|'unknown'{
  if(current===null)return 'unknown';
  if(previous===null||current===previous)return current?'pass':'fail';
  return current?'improved':'regressed';
}
