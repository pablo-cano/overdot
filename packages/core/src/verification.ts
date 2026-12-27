import { z } from 'zod';
import { parseTrial, trialChecks } from './trial';

const key = z.string().regex(/^[\p{L}_][\p{L}\p{N}_-]{0,39}$/u);
const fields = z.array(key).min(1).max(12);
const jsonRule = z
  .strictObject({
    required: fields.optional(),
    types:z.record(key,z.enum(['string','number','boolean','array','object'])).optional(),
    ranges:z.record(key,z.tuple([z.number(),z.number()]).refine(([lo,hi])=>lo<=hi)).optional(),
    enums:z.record(key,z.array(z.string().max(80)).min(1).max(12)).optional(),
    currencies:fields.optional(),
    rows:z.strictObject({field:key,required:fields}).optional(),
    dates: fields.optional(),
    sources: key.optional(),
    equals: z.record(key, z.union([z.number(), z.string(), z.boolean()])).optional(),
    sum: z.strictObject({ parts: fields, total: key }).optional(),
  })
  .refine((v) => !!(v.currencies || v.rows || Object.keys(v.types??{}).length || Object.keys(v.ranges??{}).length || Object.keys(v.enums??{}).length || v.required || v.dates || v.sources || v.sum || Object.keys(v.equals ?? {}).length));
const verdict = z.strictObject({
  verdict: z.enum(['accept', 'correct', 'reject']),
  reason: z.string().trim().min(1).max(1200),
  evidence: z.array(z.string().trim().min(1).max(300)).min(1).max(8),
});
function parse(text: string) {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}
export const reviewVerdict = (text: string) => verdict.safeParse(parse(text)).data;
export function validCriterion(rule: string, independent = false) {
  if (rule.startsWith('@regex ')) {
    const pattern = rule.slice(7);
    if (!pattern || pattern.length > 120 || /[()*+?{}|]/u.test(pattern) || /\\(?![dswDSW.])/u.test(pattern))
      return false;
    try {
      new RegExp(pattern, 'u');
      return true;
    } catch {
      return false;
    }
  }
  if (rule === '@review') return independent;
  if (rule.startsWith('@json ')) return jsonRule.safeParse(parse(rule.slice(6))).success;
  if (rule.startsWith('@trial ')) {
    const spec = parseTrial(rule);
    return !!spec && !spec.calls;
  }
  return !rule.startsWith('@exact ') || !!rule.slice(7).trim();
}
export function acceptsResult(reply: string, rule: string, independent = false) {
  if (!validCriterion(rule, independent)) return false;
  if (rule === '@review') return reviewVerdict(reply)?.verdict === 'accept';
  if (rule.startsWith('@regex ')) return new RegExp(rule.slice(7), 'u').test(reply);
  if (rule.startsWith('@exact ')) return reply.trim() === rule.slice(7);
  if (rule.startsWith('@trial ')) return trialChecks(reply, rule).every((v) => v === true);
  if (!rule.startsWith('@json ')) return reply.toLowerCase().includes(rule.toLowerCase());
  const data = parse(reply);
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  const read = (name: string) =>
    Object.hasOwn(data, name) ? (data as Record<string, unknown>)[name] : undefined;
  const spec = jsonRule.parse(parse(rule.slice(6)));
  for(const [name,type] of Object.entries(spec.types??{})){
    const value=read(name);
    if(value==null||(Array.isArray(value)?'array':typeof value)!==type||
       (type==='number'&&!Number.isFinite(value)))return false;
  }
  for(const [name,[low,high]] of Object.entries(spec.ranges??{})){
    const value=read(name);
    if(typeof value!=='number'||value<low||value>high)return false;
  }
  for(const [name,allowed] of Object.entries(spec.enums??{})){
    const value=read(name);
    if(typeof value!=='string'||!allowed.includes(value))return false;
  }
  for(const name of spec.currencies??[]){
    const value=read(name);
    if(typeof value!=='string'||!Intl.supportedValuesOf('currency').includes(value))return false;
  }
  if(spec.rows){
    const rows=read(spec.rows.field);
    const required=spec.rows.required;
    if(!Array.isArray(rows)||!rows.length||rows.length>200||
      !rows.every(row=>row&&typeof row==='object'&&!Array.isArray(row)&&required.every(k=>
        Object.hasOwn(row,k)&&row[k]!=null&&(typeof row[k]!=='string'||row[k].trim()))))return false;
  }
  for (const name of spec.required ?? []) {
    const value = read(name);
    if (value == null || (typeof value === 'string' && !value.trim())) return false;
  }
  for (const [name, value] of Object.entries(spec.equals ?? {})) if (read(name) !== value) return false;
  for (const name of spec.dates ?? []) {
    const value = read(name);
    if (
      typeof value !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      !Number.isFinite(Date.parse(value)) ||
      new Date(value).toISOString().slice(0, 10) !== value
    )
      return false;
  }
  if (spec.sources) {
    const list = read(spec.sources);
    if (!Array.isArray(list) || !list.length || !list.every((s) => typeof s === 'string' && s.trim()))
      return false;
  }
  if (spec.sum) {
    const total = read(spec.sum.total);
    const items = spec.sum.parts.map(read);
    if (
      !Number.isSafeInteger(total) ||
      !items.every(Number.isSafeInteger) ||
      spec.sum.parts.includes(spec.sum.total) ||
      new Set(spec.sum.parts).size !== items.length
    )
      return false;
    if ((items as number[]).reduce((a, b) => a + BigInt(b), 0n) !== BigInt(total as number)) return false;
  }
  return true;
}
