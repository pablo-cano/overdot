import { Temporal } from '@js-temporal/polyfill';
import type { AutomationRule } from './automation';
import { z } from 'zod';
import { suitableLesson } from './learning';

const plain = (s: string) =>
  s.normalize('NFKD').replace(/\p{M}/gu, '').normalize('NFC').toLowerCase().replace(/\s+/gu, ' ').trim();
const currencyWords: Record<string, string> = {
  '€': 'eur',
  '£': 'gbp',
  us$: 'usd',
  eur: 'eur',
  euro: 'eur',
  euros: 'eur',
  유로: 'eur',
  usd: 'usd',
  dolar: 'usd',
  dolares: 'usd',
  dollar: 'usd',
  dollars: 'usd',
  달러: 'usd',
  gbp: 'gbp',
  libra: 'gbp',
  pound: 'gbp',
  jpy: 'jpy',
  yen: 'jpy',
  cad: 'cad',
  mxn: 'mxn',
  chf: 'chf',
  aud: 'aud',
};
export function currency(text: string) {
  const key = plain(text);
  return Object.hasOwn(currencyWords, key) ? currencyWords[key] : undefined;
}
const tokens = (s: string) =>
  plain(s)
    .replace(/€/gu, ' eur ')
    .replace(/£/gu, ' gbp ')
    .replace(/us\$/gu, ' usd ')
    .replace(
      /\b(?:moneda de la union europea|currency of the european union|monnaie unique europeenne|european single currency)\b/gu,
      ' eur ',
    )
    .match(/[\p{L}\p{N}]+/gu)
    ?.map((w) => currency(w) ?? w) ?? [];
const negation =
  /\b(?:no|never|not|don t|dont|avoid|except|instead of|rather than|sin|nunca|evita|excepto|en vez de|en lugar de|ni|nicht|kein|keine|statt|ohne|vermeide|jamais|pas|sans|sauf|au lieu de|non|mai|senza|anziche|invece di|al posto di)\b/iu;
function mention(text: string, term: string) {
  const wanted = tokens(term);
  if (!wanted.length) return { yes: false, no: false };
  let yes = false,
    no = false;
  for (const part of plain(text)
    .replace(
      /\b(?:en vez de|en lugar de|instead of|rather than|statt|au lieu de|invece di) ([\p{L}€£]+) (?=usa|utiliza|use|prefer|utilise|verwende)/gu,
      'no $1, ',
    )
    .split(/[.!?;,\n。]|(?:\b(?:pero|but|sondern|mais|ma)\b)/iu)) {
    const words = tokens(part);
    for (let i = 0; i <= words.length - wanted.length; i++) {
      if (!wanted.every((w, j) => words[i + j] === w)) continue;
      const left = words.slice(Math.max(0, i - 6), i).join(' ');
      if (
        negation.test(left) ||
        /^(?:대신|말고|제외|사용하지)/u.test(words[i + wanted.length] ?? '') ||
        /^(?:is not|is forbidden|is (?:wrong|incorrect|invalid)|no (?:se|es|debe|esta)|es (?:incorrect[ao]|errone[ao]|fals[ao])|n est pas|non e|ist (?:nicht|falsch)|prohibido|verboten)\b/u.test(
          words.slice(i + wanted.length, i + wanted.length + 5).join(' '),
        )
      )
        no = true;
      else yes = true;
    }
  }
  return { yes, no };
}
export function assessReply(reply: string, required: string, forbidden = '') {
  const terms = (s: string) =>
    s
      .split('\n')
      .map((v) => v.trim())
      .filter(Boolean);
  const checks = terms(required).map((line) => {
    const matches = line
      .split('|')
      .filter((a) => a.trim())
      .map((a) => mention(reply, a));
    return matches.some((v) => v.yes) && !matches.some((v) => v.no);
  });
  const forbiddenHits = terms(forbidden).filter((v) => mention(reply, v).yes).length;
  return {
    pass: checks.length > 0 && checks.every(Boolean) && !forbiddenHits,
    met: checks.filter(Boolean).length,
    total: checks.length,
    forbiddenHits,
  };
}
const safeName = z
  .string()
  .trim()
  .regex(/^[A-Za-z][A-Za-z0-9_]{0,39}(?:\.[A-Za-z][A-Za-z0-9_]{0,39}){0,2}$/u)
  .refine(
    (v) =>
      v.split('.').every((s) => !Object.hasOwn(Object.prototype, s)) &&
      !/secret|cookie|token|key|password|credential|authorization|signature|session|bearer|passwd/iu.test(v),
  );
const datum = z.union([
  z.number().finite(),
  z.boolean(),
  z
    .string()
    .max(180)
    .refine((s) => !/\p{C}/u.test(s) && (!s || suitableLesson(s))),
]);
export const eventFields = z
  .array(safeName)
  .max(8)
  .refine((a) => a.length === new Set(a).size);
export const conditions = z
  .array(
    z.strictObject({
      key: safeName,
      op: z.enum(['eq', 'ne', 'contains', 'excludes', 'gt', 'lt', 'gte', 'lte', 'oneOf']),
      or: z.literal(true).optional(),
      value: z.string().trim().min(1).max(100).refine(suitableLesson),
    }),
  )
  .max(12);
export const eventConfig = z
  .object({ fields: eventFields, conditions })
  .refine(
    (v) =>
      !v.conditions[0]?.or &&
      v.conditions.every(
        (c) =>
          v.fields.includes(c.key) &&
          (!['gt', 'lt', 'gte', 'lte'].includes(c.op) || Number.isFinite(Number(c.value))),
      ),
  );
export type EventConfig = z.infer<typeof eventConfig>;
export function eventData(input: unknown, config: EventConfig) {
  const parsed = z.record(z.string(), z.unknown()).safeParse(input);
  if (!parsed.success || !eventConfig.safeParse(config).success) return null;
  const output: Record<string, string | boolean | number> = {};
  for (const k of config.fields) {
    let current: unknown = parsed.data;
    for (const segment of k.split('.')) {
      if (!current || typeof current !== 'object' || Array.isArray(current) || !Object.hasOwn(current, segment))
        return null;
      current = Reflect.get(current, segment);
    }
    const item = datum.safeParse(current);
    if (!item.success) return null;
    output[k] = item.data;
  }
  let matched = true;
  for (const { key, op, value, or } of config.conditions) {
    if (or && matched) return output;
    if (or) matched = true;
    const v = output[key],
      n = Number(value);
    const contains = plain(String(v)).includes(plain(value));
    const pass =
      op === 'eq'
        ? String(v) === value
        : op === 'ne'
          ? String(v) !== value
          : op === 'contains'
            ? contains
            : op === 'excludes'
              ? !contains
              : op === 'oneOf'
                ? value.split(',').some((s) => s.trim() === String(v))
                : typeof v === 'number' &&
                  (op === 'gt' ? v > n : op === 'lt' ? v < n : op === 'gte' ? v >= n : v <= n);
    matched = matched && pass;
  }
  return matched ? output : false;
}
export const testCase = z.strictObject({
  prompt: z.string().trim().min(1).max(1200).refine(suitableLesson),
  expected: z.string().trim().min(1).max(300).refine(suitableLesson),
  forbidden: z
    .string()
    .trim()
    .max(300)
    .refine((v) => !v || suitableLesson(v))
    .optional(),
});

export function proposedAgent(reply: string) {
  if (!reply || reply.length > 12000) return;
  const text = reply.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/iu, '$1');
  const field = (size: number) => z.string().trim().min(1).max(size).refine(suitableLesson);
  try {
    const draft = z
      .strictObject({ name: field(60), description: field(300), instructions: field(3000) })
      .safeParse(JSON.parse(text));
    if (draft.success) return draft.data;
  } catch {
    return;
  }
}
export function rankTools<T extends { name: string; description?: string }>(tools: T[], goal: string) {
  const words = (s: string) =>
    new Set(plain(s.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')).match(/[\p{L}\d]{2,}/gu) ?? []);
  const want = words(goal);
  const score = (t: T) => {
    const names = words(t.name),
      details = words(t.description ?? '');
    return [...want].reduce((n, w) => n + (names.has(w) ? 3 : details.has(w) ? 1 : 0), 0);
  };
  return tools.map((tool) => ({ tool, score: score(tool) })).sort((a, b) => b.score - a.score);
}

export function inferRule(text: string, zone = 'UTC', now = Date.now()): AutomationRule | undefined {
  const s = plain(text);
  const numbers: Record<string, number> = {
    un: 1,
    una: 1,
    one: 1,
    une: 1,
    dos: 2,
    two: 2,
    deux: 2,
    due: 2,
    zwei: 2,
    tres: 3,
    three: 3,
    trois: 3,
    tre: 3,
    drei: 3,
    cuatro: 4,
    four: 4,
    cinco: 5,
    five: 5,
    seis: 6,
    six: 6,
    doce: 12,
    twelve: 12,
  };
  const interval = s.match(
    /\b(?:cada|every|toutes? les|ogni|alle)\s+([a-z]+|\d+)\s+(horas?|hours?|heures?|ore|stunden?|min(?:utes?|utos?|uti|uten)?)\b|(\d+)\s*(시간|분)마다/u,
  );
  const clock = [
    ...s.matchAll(
      /(?:^|[^\d])([01]?\d|2[0-3])[:h]([0-5]\d)(?=$|[^\d])|\b(?:a las?|at|um|alle|a)\s*([01]?\d|2[0-3])(?=[ap]m\b|\b)(?![:h]\d)|(?:오전|오후)?\s*([01]?\d|2[0-3])시(?:\s*([0-5]?\d)분)?/gu,
    ),
  ];
  const days = [
    'monday|lunes|lundi|montag|lunedi|월요일',
    'tuesday|martes|mardi|dienstag|martedi|화요일',
    'wednesday|miercoles|mercredi|mittwoch|mercoledi|수요일',
    'thursday|jueves|jeudi|donnerstag|giovedi|목요일',
    'friday|viernes|vendredi|freitag|venerdi|금요일',
    'saturday|sabado|samedi|samstag|sabato|토요일',
    'sunday|domingo|dimanche|sonntag|domenica|일요일',
  ].flatMap((a, i) =>
    a.split('|').some((w) => new RegExp('(?:^|[^a-z])' + w + 's?(?![a-z])', 'u').test(s)) ? [i + 1] : [],
  );
  const weekdays =
    /weekdays|laborables|lunes a viernes|monday (?:to|through) friday|ouvrables|werktag|feriali|평일/u.test(s);
  const once = s.match(/\b\d{4}-\d\d-\d\d\b/u)?.[0];
  const relative = /\b(?:tomorrow|demain|domani)\b|(?<!la )\bmanana\b|(?:^|ab )morgen\b|내일/u.test(s)
    ? 1
    : /\b(?:today|hoy|oggi|heute|aujourd'hui)\b|오늘/u.test(s)
      ? 0
      : null;
  const monthly = s.match(
    /\b(?:dia |jour |giorno |tag |le |il |am |on the )?(\d{1,2})(?:st|nd|rd|th|\.)?\s+(?:de cada mes|del mes|of (?:every|each|the) month|de chaque mois|di ogni mese|jedes monats)|매월\s*(\d{1,2})일/u,
  );
  if (interval) {
    if (clock.length || days.length || weekdays || once || monthly || relative !== null) return;
    const qty = interval[1] ?? interval[3]!;
    const minutes = (numbers[qty] ?? Number(qty)) * (/^(?:min|분)/u.test(interval[2] ?? interval[4]!) ? 1 : 60);
    return Number.isSafeInteger(minutes) && minutes >= 15 && minutes <= 10080
      ? { kind: 'interval', minutes }
      : undefined;
  }
  if (
    clock.length !== 1 ||
    /\b(?:except|excepto|salvo|sauf|ausser|tranne|until|hasta|quincenal|biweekly)\b|제외/u.test(s)
  )
    return;
  const m = clock[0]!;
  let h = Number(m[1] ?? m[3] ?? m[4]);
  if (/오후|\d\s*pm\b|de la tarde|de la noche|du soir|nachmittags|di sera/u.test(s) && h < 12) h += 12;
  else if (/오전|\d\s*am\b|de la noche|de la manana/u.test(s) && h === 12) h = 0;
  const time = String(h).padStart(2, '0') + ':' + (m[2] ?? m[5] ?? '00').padStart(2, '0');
  const daily =
    /\b(?:daily|every day|a diario|cada dia|todos los dias|quotidien|tous les jours|ogni giorno|taglich|jeden tag)\b|매일/u.test(
      s,
    );
  if ([!!once, relative !== null, !!monthly, weekdays || days.length > 0, daily].filter(Boolean).length !== 1)
    return;
  if (once || relative !== null) {
    const date =
      once ??
      Temporal.Instant.fromEpochMilliseconds(now)
        .toZonedDateTimeISO(zone)
        .toPlainDate()
        .add({ days: relative! })
        .toString();
    return z.iso.date().safeParse(date).success ? { kind: 'once', date, time } : undefined;
  }
  if (monthly) {
    const day = Number(monthly[1] ?? monthly[2]);
    return day > 0 && day <= 31 ? { kind: 'monthly', day, time } : undefined;
  }
  if (weekdays) return { kind: 'weekdays', time };
  if (days.length > 1) return { kind: 'multi', days, time };
  return days.length ? { kind: 'weekly', day: days[0]!, time } : { kind: 'daily', time };
}
