import { z } from 'zod';

const call = z.enum(['read_catalog:ALPHA','read_catalog:BETA','stage_review:ALPHA','stage_review:BETA']);
const rule = z.strictObject({
  winner:z.enum(['A','B','tie']).optional(),
  page:z.number().int().positive().optional(),
  quantity:z.strictObject({value:z.number(),unit:z.string().min(1),tolerance:z.number().nonnegative(),decimal:z.enum([',','.'])}).optional(),
  calls:z.array(call).optional(),
  ordered:z.boolean().optional(),
});

export function parseTrial(expected: string) {
  if (!expected.startsWith('@trial ')) return;
  try {
    const literals = new Map<string, string>();
    const input = JSON.parse(expected.slice(7), (key, value: unknown, context?: { source?: string }) => {
      if (typeof value === 'number' && (key === 'value' || key === 'tolerance')) {
        const literal = context?.source ?? String(value);
        if (Math.abs(Number(literal.split(/[eE]/u)[1] ?? 0)) > 1000) throw new RangeError();
        literals.set(key, literal);
      }
      return value;
    });
    const parsed = rule.safeParse(input);
    if (!parsed.success) return;
    const data = parsed.data;
    if (data.ordered !== undefined && !data.calls) return;
    if (data.winner || data.page || data.quantity || data.calls) return {
      ...data,
      quantity: data.quantity && { ...data.quantity, value: literals.get('value')!, tolerance: literals.get('tolerance')! },
    };
  } catch {
    return;
  }
}

function withinTolerance(amount: string, target: string, tolerance: string) {
  const parts = [amount, target, tolerance].map(text => {
    const [digits, exponent] = text.split(/[eE]/u);
    const scale = (digits!.split('.')[1]?.length ?? 0) - Number(exponent ?? 0);
    return { coefficient: BigInt(digits!.replace('.', '')), scale };
  });
  const scale = Math.max(...parts.map(part => part.scale));
  const [actual, expected, margin] = parts.map(part => part.coefficient * 10n ** BigInt(scale - part.scale));
  const delta = actual! - expected!;
  return delta >= -margin! && delta <= margin!;
}

export function trialChecks(reply:string, expected:string, trace?:readonly string[] | null) {
  const parsed = parseTrial(expected);
  if (!parsed) return [null];
  const checks:(boolean|null)[]=[];
  const {winner,page,quantity,calls,ordered}=parsed;
  if(winner){
    const conclusions=reply.split(/\r?\n/u).map(line=>line.trim().replace(/[.。!！]$/u, '').trimEnd().toLowerCase()).filter(line=>/^(?:(?:winner|ganador|sieger|vincitore|gagnant|승자)\s*:\s*|gana )?(?:a|b|tie|empate|gleichstand|parità|égalité|무승부)$/u.test(line));
    const result=conclusions[0]?.split(/[: ]+/u).at(-1);
    checks.push(!result?null:conclusions.length===1 && (winner==='tie'?!['a','b'].includes(result):result===winner.toLowerCase()));
  }
  if(page){
    const pages=Array.from(reply.matchAll(/\[p\. (\d+)\]/gu),m=>Number(m[1]));
    checks.push(pages.length?pages.every(n=>n===page):null);
  }
  if (quantity) {
    const { unit, value, tolerance, decimal } = quantity;
    const text = reply.normalize('NFKC').replaceAll('−', '-').replace(/[ \t]+/gu, ' ');
    const normalizeUnit = (name: string) => name.normalize('NFKC').replace(/[ \t]*([/⁄∕·*])[ \t]*/gu, '$1').replace(/[⁄∕]/gu, '/');
    const wanted = normalizeUnit(unit);
    const values = Array.from(text.matchAll(/(?<![\p{L}\p{N}.,+\-])((?:[+\-] ?)?\d+(?:[., ]\d+)*)\s*([\p{L}%€$£°][\p{L}\p{M}\d%€$£°]*(?:[ \t]*[/⁄∕·*][ \t]*[\p{L}\p{M}\d%€$£°]+)*)/gu))
      .filter(match => normalizeUnit(match[2]!).split(/[/·*]/u)[0] === wanted.split(/[/·*]/u)[0]);
    const format = decimal === ','
      ? /^[+-]?(?:\d+|\d{1,3}(?:\.\d{3})+|\d{1,3}(?: \d{3})+)(?:,\d+)?$/u
      : /^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,3}(?: \d{3})+)(?:\.\d+)?$/u;
    checks.push(values.length ? values.every(match => {
      const raw = match[1]!.trim().replace(/^([+-]) +/u, '$1');
      if (normalizeUnit(match[2]!) !== wanted || raw.length > 1024 || !format.test(raw)) return false;
      const amount = raw.replaceAll(' ', '').replaceAll(decimal === ',' ? '.' : ',', '').replace(',', '.');
      return withinTolerance(amount, value, tolerance);
    }) : null);
  }
  if(calls){
    const normalize=(items:readonly string[])=>JSON.stringify(ordered?items:[...items].sort());
    checks.push(trace==null?null:normalize(calls)===normalize(trace));
  }
  return checks.length?checks:[false];
}
