'use client';
import {useState} from 'react';
import {useTranslations} from 'next-intl';
import {Factory,ArrowRight,GitBranch,ClipboardCheck} from 'lucide-react';
import {buildProcess,inspectRoute,type Blueprint} from '@overdot/core';
import {Button} from '../ui/button';
import {Input,Textarea} from '../ui/fields';

export function WorkOrder({apply}:{apply:(plan:Blueprint,input:string)=>void}){
  const t=useTranslations('Factory'), all=useTranslations();
  const [goal,describe]=useState(t('taxGoal'));
  const [input,fill]=useState('function total(price, tax) { return price - tax }');
  const [target,expect]=useState('121'),[actual,test]=useState('79');
  const plan=buildProcess({topic:'software',name:t('tax'),goal,target,roles:[t('read'),t('check'),t('report')],
    inspect:t('inspect'),confirm:t('proof')+' '+target,repair:t('fix')+' '+target,report:t('summary')});
  const route=plan?inspectRoute(plan.steps[1]!, '{"result":'+actual+'}',plan.steps[0]!):'blocked';
  return <section data-factory="" className="grid min-w-0 overflow-hidden rounded-2xl border bg-card">
    <div className="flex items-start gap-3 bg-sidebar p-4 sm:p-6">
      <Factory aria-hidden className="size-10 shrink-0 rounded-xl bg-primary p-2 text-primary-foreground"/>
      <div className="grid gap-1">
        <h3 className="font-semibold">{t('title')}</h3>
        <p className="text-xl font-semibold tracking-tight">{t('headline')}</p>
        <p className="max-w-prose text-muted-foreground">{t('hint')}</p>
      </div>
    </div>
    <div className="grid min-w-0 gap-4 p-4 sm:p-6 lg:grid-cols-2">
      <div className="grid min-w-0 gap-3">
        <label>{all('Tasks.objective')}<Textarea value={goal} maxLength={300} onChange={e=>describe(e.target.value)}/></label>
        <label>{all('Blueprint.exampleData')}<Textarea className="font-mono" maxLength={1000} value={input} onChange={e=>fill(e.target.value)}/></label>
      </div>
      <div className="grid min-w-0 content-start gap-3">
        <div className="grid grid-cols-2 gap-3">
          <label>{t('target')}<Input type="number" step="any" value={target} onChange={e=>expect(e.target.value)}/></label>
          <label>{t('actual')}<Input type="number" step="any" value={actual} onChange={e=>test(e.target.value)}/></label>
        </div>
        <output className="grid gap-2 rounded-xl border p-3" aria-live="polite">
          <strong className="flex items-center gap-2"><GitBranch className="size-4"/>{route==='stopped'?all('Flow.stopped'):t(route)}</strong>
          {route==='otherwise'?t('fix'):route==='primary'?t('proof'):all('Errors.invalid')}
          <span className="flex items-center gap-2 text-xs text-muted-foreground"><ClipboardCheck className="size-4"/>{all('Blueprint.review')} × 2</span>
        </output>
        <Button data-create-order="" disabled={!plan||!input.trim()} onClick={()=>plan&&apply(plan,input)}>{t('draft')}<ArrowRight/></Button>
      </div>
    </div>
  </section>;
}
