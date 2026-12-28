import { z } from 'zod';

const label = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[^\p{C}]+$/u);
export const reviewField = z.strictObject({
  label,
  column: z.int().min(1).max(12),
  kind: z.enum(['text', 'amount', 'date', 'percent', 'unit']),
  minimum: z.string().max(64),
  correction: z
    .string()
    .trim()
    .max(160)
    .regex(/^[^\p{C}]*$/u),
  checked: z.boolean(),
});
export type ReviewField = z.infer<typeof reviewField>;
export const reviewInput = z
  .strictObject({
    id: z.uuid(),
    file: z.uuid(),
    project: z.uuid(),
    page: z.int().min(1).max(32),
    digest: z.hash('sha256'),
    name: label,
    fields: z.array(reviewField).min(1).max(16),
  })
  .refine(
    ({ fields }) =>
      new Set(fields.map((f) => f.label.toLowerCase())).size === fields.length &&
      fields.every(
        (f) =>
          !f.minimum ||
          fields.some((g) => g !== f && g.label === f.minimum && g.kind === 'amount' && f.kind === 'amount'),
      ),
  );
export type ReviewInput = z.infer<typeof reviewInput>;

function decimal(text: string) {
  const amount=text.replace(/\u2212/gu,'-').replace(/[\u00a0\u202f]/gu,' ');
  const accounting=amount.startsWith('(')&&amount.endsWith(')');
  const unsigned=accounting?amount.slice(1,-1).trim():amount;
  const currencies=unsigned.match(/EUR|USD|GBP|KRW|[€$£₩]/giu);
  if(currencies&&currencies.length>1)return;
  const clean = unsigned.replace(/^(?:EUR|USD|GBP|KRW|[€$£₩])\s*|\s*(?:EUR|USD|GBP|KRW|[€$£₩])$/giu, '');
  if (!/^[+-]?(?:\d{1,12}|\d{1,3}(?:[., \u00a0]\d{3}){1,3})(?:[.,]\d{1,2})?$/u.test(clean)) return;
  if (/^[+-]?\d{1,3}[.,]\d{3}$/u.test(clean) || /([.,])\d{3}\1\d{1,2}$/u.test(clean)) return;
  if(accounting&&/^[+-]/.test(clean))return;
  const separators=clean.match(/[., ](?=\d{3}(?:[., ]|$))/gu);
  if(separators&&new Set(separators).size>1)return;
  const value = (accounting?-1:1)*Number(clean.replace(/[., \u00a0](?=\d{3}(?:[., ]|$))/gu, '').replace(',', '.'));
  return Number.isFinite(value) ? value : undefined;
}
function currency(text:string) {
  const match = text.match(/EUR|USD|GBP|KRW|[€$£₩]/iu)?.[0]?.toUpperCase();
  const units:Record<string,string> = {'€':'EUR','$':'USD','£':'GBP','₩':'KRW'};
  return match && (units[match] ?? match);
}
export function meetsMinimum(value:string, base:string) {
  const amount=decimal(value), minimum=decimal(base);
  const a=currency(value), b=currency(base);
  return amount!==undefined && minimum!==undefined && (!a || !b || a===b) && amount>=minimum;
}
function columns(line:string,label:string){
  return line.trim().slice(label.trim().length).replace(/^[\s:：|;]+/u,'').split(/\s*[|;\t]\s*|\s{2,}/u);
}
function ambiguousAmount(line:string,field:ReviewField){
  const cells=columns(line,field.label);
  const position=field.column-1;
  const left=cells[position-1]?.trim()??'', right=cells[position+1]?.trim()??'';
  const unit=[left,right].some(v=>/^(?:[A-Z]{3}|[€$£₩])$/iu.test(v));
  if(unit&&!currency(field.correction))return true;
  if(field.correction)return false;
  const selected=cells[position]?.trim()??'';
  const grouped=(a:string,b:string)=>/^(?:(?:EUR|USD|GBP|KRW|[€$£₩])\s*)?[-+]?\d{1,3}$/iu.test(a)
    && /^\d{3}(?:[.,]\d{1,2})?(?:\s*(?:EUR|USD|GBP|KRW|[€$£₩]))?$/iu.test(b);
  return grouped(left,selected)||grouped(selected,right);
}
export function validReviewAmounts(fields:ReviewedValues) {
  return fields.every(row=>{
    if(row.kind!=='amount')return true;
    if(row.issue || !row.evidence.length || (!row.amountReviewed && row.evidence.some(e=>ambiguousAmount(e.source,row))))return false;
    if(!row.correction && (row.matches>row.evidence.length || row.evidence.some(e=>e.source.length>=320)) && !row.amountReviewed)return false;
    const base=fields.find(f=>f.label===row.minimum);
    return decimal(row.value)!==undefined && (!row.minimum || (base?.kind==='amount' && meetsMinimum(row.value,base.value)));
  });
}
function valid(value: string, kind: ReviewField['kind']) {
  if (!value || value.length > 160) return false;
  if (kind === 'amount') return decimal(value) !== undefined;
  if (kind === 'percent') return /^[+-]?\d+(?:[.,]\d+)?\s*%$/u.test(value);
  if (kind === 'unit') return /^[+-]?\d+(?:[.,]\d+)?\s*[\p{L}°²³/]+$/u.test(value);
  if (kind === 'date') {
    const parts = /^(\d\d)[/.](\d\d)[/.](\d{4})$/u.exec(value);
    if (parts && Number(parts[1]) <= 12 && Number(parts[2]) <= 12 && parts[1] !== parts[2]) return false;
    return z.iso.date().safeParse(parts ? `${parts[3]}-${parts[2]}-${parts[1]}` : value).success;
  }
  return true;
}
export function reviewValues(text: string, fields: ReviewField[], ocr: boolean) {
  const lines = text.split(/\r?\n/u);
  const items = fields.map((f) => {
    let ambiguous=false;
    const evidence = lines.flatMap((line, index) => {
      const trimmed = line.trim();
      if (!trimmed.toLowerCase().startsWith(f.label.trim().toLowerCase()) || !f.label.trim()) return [];
      const tail = trimmed.slice(f.label.trim().length);
      if (!/^[\s:：|;\t]/u.test(tail)) return [];
      const raw = columns(trimmed,f.label)[f.column-1]?.trim()??'';
      if(f.kind==='amount'&&ambiguousAmount(trimmed,f))ambiguous=true;
      return [{ line: index + 1, source: line.slice(0, 320), raw: raw.slice(0, 161) }];
    });
    const choices = [...new Set(evidence.map((e) => e.raw))];
    const value = f.correction.trim() || (choices.length === 1 ? choices[0]! : '');
    const issue: "missing"|"conflict"|"ambiguous"|null = !evidence.length
      ? 'missing'
      : choices.length > 1 && !f.correction.trim()
        ? 'conflict'
        : ambiguous || !valid(value, f.kind)
          ? 'ambiguous'
          : null;
    return { ...f, ...(f.kind==='amount'?{amountReviewed:!ambiguous}:{}), value, issue, evidence: evidence.slice(0, 4), matches: evidence.length, ocr } as const;
  });
  return items.map((row) => {
    const other = items.find((g) => g.label === row.minimum);
    const issue =
      row.issue ||
      (row.minimum &&
      (!other || other.issue || !meetsMinimum(row.value,other.value))
        ? 'rule'
        : null);
    const state = issue
      ? 'pending'
      : !row.checked
        ? ocr || row.correction
          ? 'pending'
          : 'extracted'
        : row.correction
          ? 'corrected'
          : 'validated';
    return { ...row, issue, state } as const;
  });
}
export type ReviewedValues = ReturnType<typeof reviewValues>;
export function reviewCsv(rows: string[][]) {
  return rows
    .map((row) =>
      row
        .map(
          (cell) => '"' + (/^[\s\uFEFF]*[=+\-@＝＋－＠]/u.test(cell) ? "'" : '') + cell.replaceAll('"', '""') + '"',
        )
        .join(','),
    )
    .join('\r\n');
}
