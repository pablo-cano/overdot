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

export function compareAtlas([a,x,b,y]:AtlasInput,locale:string) {
  const fmt=new Intl.NumberFormat(locale,{maximumFractionDigits:2});
  const difference=a*y-b*x;
  return {a:fmt.format(100*a/x),b:fmt.format(100*b/y),leader:difference===0?'=':difference>0?'A':'B',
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

export function atlasPlan(locale:Locale,version:number) {
  const [label,assign,compare,check,report]=copy[locale];
  return [assign,compare,check,report].map(text=>`Atlas · ${label} #${version} · ${text}`);
}

export const atlasStep=z.strictObject({input:atlasInput,position:z.int().min(0).max(3),version:z.int().positive(),previous:z.string().max(4000)});
export function atlasReply(step:z.infer<typeof atlasStep>,locale:Locale):string|undefined {
  const {input,position,version}=step;
  const [a,x,b,y]=input;
  const result=compareAtlas(input,locale);
  const words=copy[locale];
  const title=atlasPlan(locale,version)[position];
  const values=`A · ${a}/${x} = ${result.a}%   B · ${b}/${y} = ${result.b}%`;
  const conclusion=`${result.leader} · ${result.delta} ${words[5]}`;
  if (position===0) return `${title}\nNova → Vega → Leo\nA · ${a}/${x}   B · ${b}/${y}`;
  if (position>=2) {
    const comparison=atlasReply({input,version,position:1,previous:''},locale);
    const expected=position===2?comparison:atlasReply({input,version,position:2,previous:comparison!},locale);
    if (!expected || step.previous!==expected) return;
  }
  return `${title}\n${position===1?'Vega':'Leo ✓'} · ${values}\n${conclusion}\n${words[6]}`;
}
