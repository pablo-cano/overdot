'use client';
import {useState} from 'react';
import {useTranslations} from 'next-intl';
import {Factory,CodeXml,ReceiptText,TicketCheck,ArrowRight,GitBranch,ClipboardCheck} from 'lucide-react';
import {buildProcess,inspectRoute,type Blueprint} from '@overdot/core';
import {Button} from '../ui/button';
import {Input,Textarea} from '../ui/fields';

export function WorkOrder({apply}:{apply:(plan:Blueprint,input:string)=>void}){
  const t=useTranslations('Factory'), all=useTranslations();
  const cases=[
    {name:t('tax'),goal:t('taxGoal'),topic:'software',icon:CodeXml,input:'function total(price, tax) { return price - tax }',target:'121',actual:'79'},
    {name:t('receipts'),goal:t('receiptsGoal'),topic:'documents',icon:ReceiptText,input:'A  45 EUR\nB  12 EUR\n'+t('total')+'  75 EUR',target:'57',actual:'75'},
    {name:t('tickets'),goal:t('ticketsGoal'),topic:'support',icon:TicketCheck,input:'A-1 ✓   A-2 ○   A-3 ✓   A-4 ○',target:'3',actual:'2'}
  ] as const;
  const [index,choose]=useState(0);
  const item=cases[index]!;
  const [goal,describe]=useState<string>(item.goal);
  const [input,fill]=useState<string>(item.input);
  const [target,expect]=useState<string>(item.target),[actual,test]=useState<string>(item.actual);
  const plan=buildProcess({topic:item.topic,name:item.name,goal,target,roles:[t('read'),t('check'),t('report')],
    inspect:t('inspect'),confirm:t('proof')+' '+target,repair:t('fix')+' '+target,report:t('summary')});
  const route=plan?inspectRoute(plan.steps[1]!, '{"result":'+actual+'}',plan.steps[0]!):'blocked';
  return <section data-factory="" className="grid min-w-0 overflow-hidden rounded-2xl border bg-card">
    <div className="flex items-start gap-3 bg-sidebar p-4 sm:p-6">
      <Factory aria-hidden className="size-10 shrink-0 rounded-xl bg-primary p-2 text-primary-foreground"/>
      <div className="grid gap-1">
        <h3 className="font-semibold">{t('title')}</h3>
        <p className="text-xl font-semibold tracking-tight">{index?t('exercise'):t('headline')}</p>
        <p className="max-w-prose text-muted-foreground">{t('hint')}</p>
      </div>
    </div>
    <div role="group" aria-label={t('choose')} className="grid gap-2 px-4 pt-4 sm:grid-cols-3 sm:px-6">
      {cases.map(({name,icon:Icon,...c},i)=><button type="button" className="flex items-center gap-2 rounded-xl border p-3 text-left font-semibold hover:bg-muted aria-pressed:border-primary aria-pressed:bg-primary/10" key={name}
        aria-pressed={i===index} onClick={()=>{
          if((goal!==item.goal||input!==item.input||target!==item.target)&&!confirm(t('replace')))return;
          choose(i);describe(c.goal);fill(c.input);expect(c.target);test(c.actual);
        }}><Icon className="size-5 shrink-0"/>{name}</button>)}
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
        <div className="grid grid-cols-2 gap-2">
          <Button size="sm" variant="outline" disabled={!plan} onClick={()=>test(target)}>{t('tryMatch')}</Button>
          <Button size="sm" variant="outline" onClick={()=>test(Number(target)===Number(item.actual)?'0':item.actual)}>{t('tryMismatch')}</Button>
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
