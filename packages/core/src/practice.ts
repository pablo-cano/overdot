import { z } from 'zod';
import { currency } from './workflows';
import { suitableLesson } from './learning';

const clean = (length: number) => z.string().trim().min(1).max(length).refine(suitableLesson);
const rule = { title: clean(60), value: clean(600) };
const current = { id: z.uuid(), stamp: z.int().positive() };
export const practiceAction = z.discriminatedUnion('action', [
  z.strictObject({ action:z.literal('restoreRule'),...current,version:z.int().nonnegative() }),
  z.strictObject({ action: z.literal('undo'), batch: z.uuid(), project: z.uuid() }),
  z.strictObject({
    action: z.literal('summarize'),
    project: z.uuid(),
    left: z.uuid(),
    right: z.uuid(),
    v1: z.int().positive(),
    v2: z.int().positive(),
    title: clean(100),
    body: clean(2000),
  }),
  z.strictObject({ action: z.literal('eraseVault'), id: z.uuid() }),
  z.strictObject({ action: z.literal('dream'), enabled: z.boolean() }),
  z.strictObject({
    action: z.literal('import'),
    project: z.uuid(),
    source: clean(60),
    entries: z
      .array(z.strictObject({ title: clean(100), body: clean(2000) }))
      .min(1)
      .max(10),
  }),
  z.strictObject({ action: z.literal('settings'), enabled: z.boolean() }),
  z.strictObject({
    action: z.literal('propose'),
    ...rule,
    agent: z.uuid().optional(),
    project: z.uuid().optional(),
    skill: z.uuid().optional(),
  }),
  z.strictObject({
    action: z.literal('resolve'),
    ...current,
    decision: z.enum(['accept', 'dismiss', 'forget']),
  }),
  z.strictObject({
    action: z.literal('improve'),
    ...current,
    skill: z.uuid(),
    revision: z.int().positive(),
    instructions: clean(2000),
  }),
  z.strictObject({ action: z.literal('rate'), task: z.uuid(), skill: z.uuid(), passed: z.boolean() }),
]);
export type PracticeAction = z.infer<typeof practiceAction>;

export const normalizeRule = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s.。!]+$/u, '')
    .replace(/\s+/gu, ' ')
    .trim();
export function memoryTopic(text: string) {
  return normalizeRule(text)
    .replace(/^(?:la |el |the |die |der |le |il )/u, '')
    .replace(/^(?:language|idioma|sprache|langue|lingua|언어)$/u, 'language')
    .replace(/^(?:format|formato|형식)$/u, 'format')
    .replace(
      /\b(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|lunedì|martedì|mercoledì|giovedì|venerdì|sabato|domenica)\b|[월화수목금토일]요일/gu,
      '#day',
    )
    .replace(/^(?:divisa|moneda|currency|monnaie|währung|valuta|통화)$/u, 'moneda')
    .replace(
      /\b(?:lunes|martes|miércoles|miercoles|jueves|viernes|sábado|sabado|domingo|monday|tuesday|wednesday|thursday|friday|saturday|sunday)s?\b/gu,
      '#day',
    )
    .replace(/\s+/gu, ' ')
    .trim();
}

function implicit(input: string) {
  const value = input.trim().replace(/[.!。]+$/u, '');
  const fixed = value.match(
    /^(?:a partir de ahora|en adelante|de ahora en adelante|mejor|prefiero(?: que)?|from now on|instead|i prefer|désormais|je préfère|dorénavant|ab jetzt|ab sofort|ich bevorzuge|d'ora in poi|preferisco|앞으로|이제부터)[,\s]+(.+)$/iu,
  )?.[1];
  const text = fixed ?? value;
  const normalized = value.normalize('NFKD').replace(/\p{M}/gu, '').normalize('NFC').toLowerCase();
  const stable =
    /\b(?:default|future|always|por defecto|proximas?|siempre|par defaut|prochaines?|standardwahrung|standard|kunftigen|predefinit[oa]|prossime)\b|기본|앞으로/u.test(
      normalized,
    );
  const subject = /\b(?:moneda|currency|divisa|devise|monnaie|(?:standard)?wahrung|valuta)\b|통화/u.test(
    normalized,
  );
  if ((stable || fixed) && !subject) {
    const format = /\b(?:format|formato|dateiformat|formatierung)\b|형식/u.test(normalized);
    const language = /\b(?:language|idioma|sprache|langue|lingua)\b|언어/u.test(normalized);
    if (
      (format || language) &&
      /\b(?:no|never|not|except|unless|if|si|nur|solo|nicht|non|pas|uniquement|only|excepto|salvo|sin|without)\b|제외|이번|않/u.test(
        normalized,
      )
    )
      return;
    if (format && !language) {
      const formats = new Set(normalized.match(/\b(?:csv|pdf|json|xlsx|html|xml|markdown|docx|txt)\b/gu));
      if (formats.size === 1) return { title: 'format', value: [...formats][0]!.toUpperCase() };
      if (formats.size > 1) return;
    }
    if (language && !format) {
      const names = [
        ['English', /\b(?:english|ingles|englisch|anglais|inglese)\b|영어/u],
        ['Español', /\b(?:spanish|espanol|spanisch|espagnol|spagnolo)\b|스페인어/u],
        ['Français', /\b(?:french|frances|franzosisch|francais|francese)\b|프랑스어/u],
        ['Italiano', /\b(?:italian|italiano|italienisch|italien)\b|이탈리아어/u],
        ['Deutsch', /\b(?:german|aleman|deutsch|allemand|tedesco)\b|독일어/u],
        ['한국어', /\b(?:korean|coreano|koreanisch|coreen)\b|한국어/u],
      ] as const;
      const matches = names.filter(([, pattern]) => pattern.test(normalized));
      if (matches.length === 1) return { title: 'language', value: matches[0]![0] };
      if (matches.length > 1) return;
    }
  }
  if (stable && subject) {
    if (
      /\b(?:no|never|not|except|unless|if|si|nur|solo|nicht|non|pas|uniquement|only|excepto|salvo|sin|without)\b|제외|이번|않/u.test(
        normalized,
      )
    )
      return;
    const words = normalized.replace(/([a-z])(?:로|으로|를|을)/gu, '$1 ').match(/[\p{L}]+|[€£]/gu) ?? [];
    const values = new Set(words.map(currency).filter(Boolean));
    const code = values.size === 1 ? [...values][0] : undefined;
    if (code) return { title: 'moneda', value: code.toUpperCase() };
    if (values.size) return;
  }
  const change =
    text.match(
      /^(?:usa|utiliza|utilise[rz]?|usare|utilizza|verwende[n]?|nutze|nimm|use|switch to|passer à|passa a|cambia a)\s+([\p{L}]+)(?:\s+(?:en vez de|en lugar de|au lieu de|à la place de|al posto di|invece di|anziché|statt|anstelle von|instead of|rather than)\s+[\p{L}]+)?$/iu,
    ) ??
    text.match(/^(?:[\p{L}]+\s*대신\s*)?([\p{L}]+?)(?:을|를)?\s*(?:사용|써|적용|선호)/u) ??
    (fixed ? text.match(/^(?:(?:en|in|avec|mit)\s+)?([\p{L}]+)(?:,.*)?$/iu) : null);
  const target = change?.[1] && currency(change[1]);
  if (target) return { title: 'moneda', value: target.toUpperCase() };
  const pair = text.match(
    /^(?:le |la |il |die |der )?(.{2,48}?)\s+(?:devrait être|doit être|sera|soll(?:te)?(?: jetzt)?|ist jetzt|deve essere|diventa|sarà|이제)\s+(.+)$/iu,
  );
  if (pair) return { title: pair[1]!, value: currency(pair[2]!)?.toUpperCase() ?? pair[2]! };
  const choice =
    text.match(
      /^(?:usa(?:mos)?|utiliza|cambia a|mejor|use|switch to)?\s*(EUR|USD|GBP|JPY|CAD|MXN|CHF|AUD)(?:\s+(?:en vez de|en lugar de|instead of|no|rather than)\s+\w+)?$/iu,
    ) ??
    text.match(/^(?:la |the )?(?:moneda|divisa|currency)\s+(?:es|será|is|should be|debe ser)\s+([A-Z]{3})$/iu);
  if (choice && (fixed || choice[0] !== choice[1])) return { title: 'moneda', value: choice[1]!.toUpperCase() };
  const switchTo =
    text.match(
      /^(.{2,55}?)\s+(?:ya no es|is no longer)\s+.+?[, ]+(?:ahora es|es|now it is|it is|sino)\s+(.+)$/iu,
    ) ?? text.match(/^(.{2,55}?)\s+(?:pasa a ser|cambia a|should now be|debe ser|tiene que ser)\s+(.+)$/iu);
  if (switchTo) return { title: switchTo[1]!, value: switchTo[2]! };
  const instead = text.match(
    /^(?:no[, ]+)?(?:usa|utiliza|use|pon|write|escribe|incluye|include)\s+(.+?)\s+(?:en vez de|en lugar de|instead of|rather than)\s+(.+)$/iu,
  );
  if (instead) return { title: instead[2]!, value: instead[1]! };
  if (
    fixed ||
    /^(?:ya no |no vuelvas a |stop |do not |don't |no longer )/iu.test(text) ||
    /^(?:los informes se envían|reports are sent) /iu.test(text)
  )
    return {
      title: text
        .replace(/^(?:ya no |no vuelvas a |stop |do not |don't |no longer )/iu, '')
        .replace(/^(?:incluye|incluyas|excluye|excluyas|include|exclude)\s+/iu, '')
        .slice(0, 60),
      value,
    };
}

export function extractRule(input: string) {
  for (const sentence of input.split(/[\n]+|(?<=[.!?。])\s+/u)) {
    const match =
      /^\s*(?:recuerda(?: que)?|correcci[óo]n|siempre|nunca|remember(?: that)?|correction|always|never|ricorda|correzione|retiens|toujours|merke dir|korrektur|기억|수정)(?=[\s:])[\s:]+(.{3,600})$/iu.exec(
        sentence,
      );
    if (
      sentence.length > 640 ||
      /[?？]/u.test(sentence) ||
      !suitableLesson(sentence) ||
      /\b(?:solo para esta|only for this|uniquement pour cette|nur für diese|solo per questa|hoy|esta vez|por esta vez|today|this time|this once|diesmal|heute|cette fois|aujourd'hui|oggi|questa volta)\b|이번만|이번에는|오늘|에만/iu.test(
        sentence,
      )
    )
      continue;
    const candidate = /^\s*(?:never|nunca)\b/iu.test(sentence) ? undefined : implicit(match?.[1] ?? sentence);
    if (candidate && (!match || !/[=:]/u.test(match[1]!))) {
      const parsed = z.object(rule).safeParse(candidate);
      if (parsed.success && memoryTopic(parsed.data.title)) return parsed.data;
    }
    if (!match) continue;
    const pair = /^([^=:]{2,60})\s*[:=]\s*(.+)$/u.exec(match[1]!);
    const value =
      pair?.[2] ??
      sentence.trim().replace(/^(?:recuerda(?: que)?|remember(?: that)?|correcci[óo]n|correction)[\s:]+/iu, '');
    const title =
      pair?.[1] ??
      value
        .replace(
          /\b(?:siempre|nunca|always|never|no|sin|con|with|without|not|do|include|exclude|incluir|excluir|incluyas|incluye)\b/giu,
          ' ',
        )
        .replace(/\s+/gu, ' ')
        .trim()
        .slice(0, 60);
    const parsed = z.object(rule).safeParse({ title, value });
    if (parsed.success && normalizeRule(parsed.data.title)) return parsed.data;
  }
}
