import { z } from 'zod';
import type { Locale } from './locales';

const count=z.int().min(0).max(999999);
export const atlasInput=z.tuple([count,count.positive(),count,count.positive()]).refine(([a,x,b,y])=>a<=x && b<=y);
export type AtlasInput=z.infer<typeof atlasInput>;
export const example:AtlasInput=[21,24,15,24];

export function parseAtlas(csv:string) {
  const match=/^market,returned,total\r?\nA,(\d{1,6}),(\d{1,6})\r?\nB,(\d{1,6}),(\d{1,6})$/u.exec(csv.trim());
  return match && atlasInput.safeParse(match.slice(1).map(Number)).data;
}

const field=z.string().trim().min(1).max(64).regex(/^[^=+\-@\p{C}][^\p{C}]*$/u);
const normalized=(value:string)=>value.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ');
export const atlasDefinition=z.strictObject({metric:field,first:field,second:field,part:field,total:field,period:field})
  .refine(d=>normalized(d.first)!==normalized(d.second)&&normalized(d.part)!==normalized(d.total));
export type AtlasDefinition=z.infer<typeof atlasDefinition>;
export function repeatedObservation(previous:{input:AtlasInput;definition?:AtlasDefinition|null;status:string},input:AtlasInput,definition?:AtlasDefinition){
  return previous.status==='stopped' && input.every((n,i)=>n===previous.input[i])
    && normalized(previous.definition?.period.trim()??'')===normalized(definition?.period.trim()??'');
}
export function parseSheet(source:string) {
  const rows=source.replace(/\r\n/g,'\n').replace(/\n$/,'').split('\n');
  if(rows.length!==2)return;
  const sep=rows[0]!.match(/[\t,;]/u)?.[0];
  if(!sep)return;
  const cells=rows.map(s=>s.split(sep).map(x=>x.trim()));
  if(cells.some(row=>row.length!==2||row.some(value=>!/^\d{1,6}$/u.test(value))))return;
  return atlasInput.safeParse(cells.flat().map(Number)).data;
}

export function compareAtlas([a,x,b,y]:AtlasInput,locale:string) {
  const fmt=new Intl.NumberFormat(locale,{maximumFractionDigits:2});
  const difference=a*y-b*x;
  const percent=(n:number,d:number)=>n>0 && 100*n/d<0.005?'<'+fmt.format(0.01):fmt.format(100*n/d);
  return {a:percent(a,x),b:percent(b,y),leader:difference===0?'=':difference>0?'A':'B',
    delta:Math.abs(difference)*100/(x*y)<0.005 && difference!==0 ? '<'+fmt.format(0.01):fmt.format(Math.abs(difference)*100/(x*y))};
}

const copy={
  en:['Simulation','Assign the comparison','Compare return rates','Verify both ratios','Prepare the approved report','percentage points','Descriptive comparison only'],
  es:['Simulación','Asignar la comparación','Comparar tasas de retorno','Verificar ambos porcentajes','Preparar el informe aprobado','puntos porcentuales','Comparación solo descriptiva'],
  fr:['Simulation','Attribuer la comparaison','Comparer les taux de retour','Vérifier les deux taux','Préparer le rapport approuvé','points de pourcentage','Comparaison descriptive uniquement'],
  it:['Simulazione','Assegnare il confronto','Confrontare i tassi di ritorno','Verificare entrambi i tassi','Preparare il rapporto approvato','punti percentuali','Solo confronto descrittivo'],
  de:['Simulation','Vergleich zuweisen','Rückkehrraten vergleichen','Beide Quoten prüfen','Genehmigten Bericht erstellen','Prozentpunkte','Rein beschreibender Vergleich'],
  ko:['시뮬레이션','비교 작업 배정','재방문율 비교','두 비율 검증','승인된 보고서 작성','%p','기술 통계 비교 전용'],
} as const;

const manual={en:'Manually entered data',es:'Datos introducidos manualmente',fr:'Données saisies manuellement',de:'Manuell eingegebene Daten',it:'Dati inseriti manualmente',ko:'직접 입력한 데이터'};
export function atlasPlan(locale:Locale,version:number,definition?:AtlasDefinition) {
  const [label,assign,compare,check,report]=copy[locale];
  return [assign,definition?.metric??compare,check,report].map(text=>`Atlas · ${label} #${version} · ${text}`);
}

export const atlasStep=z.strictObject({definition:atlasDefinition.optional(),input:atlasInput,position:z.int().min(0).max(3),version:z.int().positive(),previous:z.string().max(4000)});
export function atlasReply(step:z.infer<typeof atlasStep>,locale:Locale):string|undefined {
  const {input,position,version}=step;
  const [a,x,b,y]=input;
  const result=compareAtlas(input,locale);
  const words=copy[locale];
  const d=step.definition;
  const title=atlasPlan(locale,version,d)[position]+(d?'\n'+manual[locale]+' · '+d.metric+' · '+d.period+'\n'+d.part+' / '+d.total+'\nA · '+d.first+'   B · '+d.second:'');
  const values=`A · ${a}/${x} = ${result.a}%   B · ${b}/${y} = ${result.b}%`;
  const conclusion=`${d&&result.leader!=='='?(result.leader==='A'?d.first:d.second):result.leader} · ${result.delta} ${words[5]}`;
  if (position===0) return `${title}\nNova → Vega → Leo\nA · ${a}/${x}   B · ${b}/${y}`;
  if (position>=2) {
    const comparison=atlasReply({input,version,definition:d,position:1,previous:''},locale);
    const expected=position===2?comparison:atlasReply({input,version,definition:d,position:2,previous:comparison!},locale);
    if (!expected || step.previous!==expected) return;
  }
  return `${title}\n${position===1?'Vega':'Leo ✓'} · ${values}\n${conclusion}\n${words[6]}`;
}
