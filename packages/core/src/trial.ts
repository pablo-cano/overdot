import { z } from 'zod';

const call = z.enum(['read_catalog:ALPHA','read_catalog:BETA','stage_review:ALPHA','stage_review:BETA']);
const rule = z.strictObject({
  winner:z.enum(['A','B','tie']).optional(),
  page:z.number().int().positive().optional(),
  quantity:z.strictObject({value:z.number(),unit:z.string().min(1),tolerance:z.number().nonnegative(),decimal:z.enum([',','.'])}).optional(),
  calls:z.array(call).optional(),
  ordered:z.boolean().optional(),
});

export function trialChecks(reply:string, expected:string, trace?:readonly string[] | null) {
  const parsed=rule.safeParse((()=>{try{return JSON.parse(expected.slice(7));}catch{return null;}})());
  if(!parsed.success) return [false];
  const checks:(boolean|null)[]=[];
  const {winner,page,quantity,calls,ordered}=parsed.data;
  if(winner){
    const conclusions=reply.split(/\r?\n/u).map(line=>line.trim().toLowerCase()).filter(line=>/^(?:(?:winner|ganador|sieger|vincitore|gagnant|승자)\s*:\s*|gana )?(?:a|b|tie|empate|gleichstand|parità|égalité|무승부)$/u.test(line));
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
    const values = Array.from(text.matchAll(/(?<![\p{L}\p{N}.,+\-])((?:[+\-] ?)?\d+(?:[., ]\d+)*)\s*([\p{L}%€$]+)/gu))
      .filter(match => match[2] === unit.normalize('NFKC'));
    const format = decimal === ','
      ? /^[+-]?(?:\d+|\d{1,3}(?:\.\d{3})+|\d{1,3}(?: \d{3})+)(?:,\d+)?$/u
      : /^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,3}(?: \d{3})+)(?:\.\d+)?$/u;
    checks.push(values.length ? values.every(match => {
      const raw = match[1]!.trim().replace(/^([+-]) +/u, '$1');
      if (!format.test(raw)) return false;
      const amount = raw.replaceAll(' ', '').replaceAll(decimal === ',' ? '.' : ',', '').replace(',', '.');
      return Math.abs(Number(amount) - value) <= tolerance;
    }) : null);
  }
  if(calls){
    const normalize=(items:readonly string[])=>JSON.stringify(ordered?items:[...items].sort());
    checks.push(trace==null?null:normalize(calls)===normalize(trace));
  }
  return checks.length?checks:[false];
}
