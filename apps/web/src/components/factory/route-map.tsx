import {GitFork,ArrowDown,PauseCircle} from 'lucide-react';
import {useTranslations} from 'next-intl';
import type {Blueprint} from '@overdot/core';

export function RouteMap({draft,index,select,team}:{draft:Blueprint;index:number;select:(i:number)=>void;team:boolean}){
  const t=useTranslations();
  const steps=draft.steps;
  const step=steps[index]!;
  const from=step.source??index;
  const next=steps.flatMap((s,i)=>i>index&&(s.source??i)===index+1?[i]:[]);
  const branch=!!(step.condition||step.when);
  const jump=(n:number)=><button type="button" className="rounded-lg border bg-card px-3 py-1 text-left underline underline-offset-4 hover:bg-accent" key={n}
    onClick={()=>select(n)}>{n+1} · {steps[n]?.role}</button>;
  return <section data-route-map="" className="grid min-w-0 justify-items-center gap-2 rounded-xl border bg-background p-3">
    <h4 className="justify-self-start font-semibold">{t('Factory.route')}</h4>
    <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
      {t('Factory.reads')} {index?jump(from-1):<code>$input</code>}
      {branch&&<><GitFork size={16}/>{t('Factory.tests')} {jump(index-1)}</>}
    </div>
    <ArrowDown size={16} aria-hidden/>
    <strong className="flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-primary-foreground">{index+1} · {step.role}</strong>
    {index>0&&(step.review||step.manual||team)&&<span className="flex items-center gap-2 text-xs"><PauseCircle size={16}/>{t('Blueprint.review')}</span>}
    {step.condition&&<div className="flex flex-wrap items-center justify-center gap-2 text-xs">
      <strong>{t(`Branch.${step.condition.mode}`)}</strong>
      {step.condition.rules.map((r,n)=><span key={n} className="rounded-md border p-2">
        {r.path||t('StudioPlan.text')} · {t(`Branch.${r.op}`)} {['exists','isEmpty'].includes(r.op)?'':r.value}
      </span>)}
    </div>}
    {step.when&&<span>{t('Flow.when')} · {step.when}</span>}
    <div className={'grid min-w-0 w-full gap-3 '+(branch?'sm:grid-cols-2':'')}>
      <div className="rounded-lg border-l-4 border-teal-500 bg-teal-500/10 p-3">
        {branch&&<strong className="block">↙ {t('Factory.match')}</strong>}{step.prompt}
      </div>
      {branch&&<div className="rounded-lg border-l-4 border-amber-500 bg-amber-500/10 p-3">
        <strong className="block">↘ {t('Factory.miss')}</strong>{step.otherwise||t('Flow.stopped')}
      </div>}
    </div>
    <div className="flex min-w-0 flex-wrap items-center justify-center gap-2 text-xs">
      {next.length?<>{t('Factory.feeds')} {next.map(jump)}</>:index===steps.length-1?t('Branch.end'):'—'}
    </div>
  </section>;
}
