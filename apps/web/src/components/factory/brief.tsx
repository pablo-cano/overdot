'use client';
import {useWorkspaceSession} from '../workspace-session';
import {useState,useEffect} from 'react';
import {useTranslations} from 'next-intl';
import {Factory,CodeXml,ReceiptText,TicketCheck,ArrowRight,GitBranch,ClipboardCheck} from 'lucide-react';
import {numericReply,buildProcess,inspectRoute,type Blueprint} from '@overdot/core';
import {Button} from '../ui/button';
import {Input,Textarea} from '../ui/fields';

export function rehearse(t:ReturnType<typeof useTranslations<'Factory'>>,topic:Parameters<typeof buildProcess>[0]['topic'],name:string,goal:string,target:string,actual:string){
  const plan=buildProcess({topic,name,goal,target,roles:[t('read'),t('check'),t('report')],
    inspect:t('inspect'),confirm:t('proof')+' '+t('target')+' = '+target,repair:t('fix')+' '+t('target')+' = '+target,report:t('summary')});
  const route=plan?inspectRoute(plan.steps[1]!, numericReply(actual)??'',plan.steps[0]!):'blocked';
  return {plan,route} as const;
}

export function WorkOrder({standalone,apply}:{standalone?:boolean;apply:(plan:Blueprint,input:string)=>void}){
  const t=useTranslations('Factory'), all=useTranslations();
  const cases=[
    {name:t('tax'),goal:t('taxGoal'),topic:'software',icon:CodeXml,input:'function total(price, tax) { return price - tax }',target:'121',actual:'79'},
    {name:t('receipts'),goal:t('receiptsGoal'),topic:'documents',icon:ReceiptText,input:'A  45 EUR\nB  12 EUR\n'+t('total')+'  75 EUR',target:'57',actual:'75'},
    {name:t('tickets'),goal:t('ticketsGoal'),topic:'support',icon:TicketCheck,input:'A-1 ✓   A-2 ○   A-3 ✓   A-4 ○',target:'3',actual:'2'}
  ] as const;
  const {drafts}=useWorkspaceSession();
  const [initial]=useState(()=>standalone?drafts.get('first:tax'):undefined);
  useEffect(()=>{
    if(initial){
      drafts.delete('first:tax');
      document.querySelector<HTMLElement>('[data-factory]')?.focus();
    }
  },[drafts,initial]);
  const [index,choose]=useState(0);
  const item=cases[index]!;
  const [goal,describe]=useState<string>(item.goal);
  const [input,fill]=useState<string>(item.input);
  const [target,expect]=useState<string>(item.target),[actual,test]=useState<string>(initial==="121"?"121":item.actual);
  const {plan,route}=rehearse(t,item.topic,item.name,goal,target,actual);
  return <section tabIndex={-1} data-factory="" className="grid min-w-0 overflow-hidden rounded-2xl border bg-card">
    <div className="flex items-start gap-3 bg-linear-to-br from-teal-500/10 via-sidebar to-sky-500/15 p-4 sm:p-6">
      <Factory aria-hidden className="size-10 shrink-0 rounded-xl bg-teal-800 p-2 text-white dark:bg-teal-300 dark:text-teal-950"/>
      <div className="grid gap-1">
        <h3 className="font-semibold">{t('title')}</h3>
        <p className="text-xl font-semibold tracking-tight">{index?t('exercise'):t('headline')}</p>
        <p className="max-w-prose text-muted-foreground">{t('hint')}</p>
      </div>
      <svg viewBox="0 0 196 80" className="ms-auto hidden w-44 shrink-0 self-center lg:block" aria-hidden="true">
        <path d="M22 40 H66 C96 40 95 17 124 17 H170 M66 40 C96 40 95 63 124 63 H170" stroke="currentColor" strokeOpacity=".24" strokeDasharray="4 4" strokeWidth="2" fill="none"/>
        {route!=='blocked'&&<path d={route==='primary'?'M22 40 H66 C96 40 95 17 124 17 H170':'M22 40 H66 C96 40 95 63 124 63 H170'} stroke={route==='primary'?'#0d9488':'#d97706'} strokeWidth="3" fill="none"/>}
        <circle cx="22" cy="40" r="18" className="fill-card stroke-current"/>
        <path d="M14 40h16m-6-6 6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2"/>
        <rect x="54" y="28" width="24" height="24" rx="5" transform="rotate(45 66 40)" className="fill-card stroke-current"/>
        <circle cx="170" cy="17" r="15" fill="#0f766e" opacity={route==='primary'?1:.35}/>
        <circle cx="170" cy="63" r="15" fill="#b45309" opacity={route==='otherwise'?1:.35}/>
        <path d="M163 17l5 5 9-10m-13 51h12m-6-6v12" fill="none" stroke="white" strokeWidth="2.5"/>
      </svg>
    </div>
    <div role="group" aria-label={t('choose')} className="grid gap-2 px-4 pt-4 sm:grid-cols-3 sm:px-6">
      {cases.map(({name,icon:Icon,...c},i)=><button type="button" className="flex items-center gap-2 rounded-xl border p-3 text-left font-semibold hover:bg-muted aria-pressed:border-teal-600 aria-pressed:bg-teal-500/10" key={name}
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
        <output className={'grid gap-2 rounded-xl border p-3 '+(route==='primary'?'border-teal-600/50 bg-teal-500/10':route==='otherwise'?'border-amber-600/50 bg-amber-500/10':'bg-muted')} aria-live="polite">
          <strong className="flex items-center gap-2"><GitBranch className="size-4"/>{route==='stopped'?all('Flow.stopped'):t(route)}</strong>
          {numericReply(actual)&&<code className="block break-all">{numericReply(actual)}</code>}
          {route==='otherwise'?t('fix'):route==='primary'?t('proof'):all('Errors.invalid')}
          <span className="flex items-center gap-2 text-xs text-muted-foreground"><ClipboardCheck className="size-4"/>{all('Blueprint.review')} × 2</span>
        </output>
        <Button data-create-order="" disabled={!plan||!input.trim()} onClick={()=>plan&&apply(plan,input)}>{t('draft')}<ArrowRight/></Button>
      </div>
    </div>
  </section>;
}
