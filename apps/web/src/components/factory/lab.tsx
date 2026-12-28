'use client';
import {useState} from 'react';
import {useTranslations} from 'next-intl';
import {FlaskConical} from 'lucide-react';
import {inspectRoute,starterCases,type Blueprint,type Scenario} from '@overdot/core';
import {Button} from '../ui/button';
import {Textarea} from '../ui/fields';

export function RouteLab({draft,index}:{draft:Blueprint;index:number}){
  const t=useTranslations();
  const step=draft.steps[index]!;
  const prior=draft.steps[index-1]!;
  const [cases,set]=useState<Scenario[]>(()=>starterCases(step));
  const outcomes=cases.map(c=>c.reply.trim()?inspectRoute(step,c.reply,prior):null);
  const hits=cases.filter((c,i)=>outcomes[i]===c.expected).length;
  const labels={primary:t('Factory.normal'),otherwise:t('Factory.alternate'),blocked:t('Factory.blocked'),stopped:t('Flow.stopped')};
  function update(n:number,patch:Partial<Scenario>){
    set(cases.map((c,i)=>i===n?{...c,...patch}:c));
  }
  return <section data-lab={index} className="grid min-w-0 gap-3 rounded-xl border bg-card p-4">
    <div className="flex flex-wrap items-center gap-2">
      <FlaskConical size={18}/><h4 className="me-auto font-semibold">{t('Factory.lab')} · {index} → {index+1}</h4>
      <output className="font-medium tabular-nums">{t('Factory.cases')} · {hits}/{cases.length}</output>
    </div>
    <p className="text-xs text-muted-foreground">{t('Factory.labHelp')}</p>
    <div className="flex gap-1" aria-hidden>{cases.map((c,i)=><span key={i} className={'h-2 flex-1 rounded-full '+(!outcomes[i]?'bg-muted':outcomes[i]===c.expected?'bg-teal-500':'bg-amber-500')}/>)}</div>
    {cases.map(({reply,expected},i)=>{
      const result=outcomes[i];
      return <div key={i} className="grid min-w-0 items-center gap-3 border-t pt-3 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_auto]">
        <label>{i+1} · {t('Branch.output')}<Textarea className="font-mono" maxLength={4000} value={reply} onChange={e=>update(i,{reply:e.target.value})}/></label>
        <label>{t('Factory.expected')}<select className="w-full rounded-lg border bg-background p-2" value={expected} onChange={e=>update(i,{expected:e.target.value as Scenario['expected']})}>
          {Object.entries(labels).map(([v,label])=><option key={v} value={v}>{label}</option>)}
        </select></label>
        <output>{t('Factory.observed')}<strong className="block">{result?(expected===result?'✓ ':'✗ ')+labels[result]:'—'}</strong></output>
        <Button variant="ghost" disabled={cases.length===1} onClick={()=>set(cases.filter((_,n)=>n!==i))}>{t('Fields.remove')}</Button>
      </div>;
    })}
    <Button className="justify-self-start" variant="outline" disabled={cases.length>=12} onClick={()=>set([...cases,{reply:'',expected:'primary'}])}>+ {t('Factory.addCase')}</Button>
  </section>;
}
