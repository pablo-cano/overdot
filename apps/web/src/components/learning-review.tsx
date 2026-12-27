'use client';

import { useState } from 'react';
import type { learningSignals } from '@overdot/db/workspace';
import { Lightbulb } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { Input, Textarea } from './ui/fields';
import { Button } from './ui/button';
import { useFlow } from './flows';

export function LearningReview({data,compact=false}:{data:Awaited<ReturnType<typeof learningSignals>>;compact?:boolean}) {
  const t=useTranslations();
  const {run,pending,error}=useFlow();
  const [saved,notice]=useState(false);
  if (compact && !data.review && !data.suggestions.length) return null;
  return <section data-signals="" className="mb-3 grid min-w-0 gap-3 rounded-xl border bg-card p-4 text-sm [overflow-wrap:anywhere]">
    <h2 className="flex items-center gap-2 font-semibold"><Lightbulb className="size-4"/>{t('Signals.title')}</h2>
    {!compact && <>
      <p className="leading-6 text-muted-foreground">{t('Signals.help')}</p>
      <Button variant="outline" aria-pressed={data.enabled} disabled={pending} className="h-auto min-h-10 justify-self-start whitespace-normal"
        onClick={()=>run({action:'signals',id:crypto.randomUUID(),enabled:!data.enabled})}>{t(data.enabled?'Signals.disable':'Signals.enable')}</Button>
      {data.enabled&&<label>{t('Signals.threshold')} <select value={data.threshold} disabled={pending}
        className="rounded-lg border bg-background p-2" onChange={e=>run({action:'signals',id:crypto.randomUUID(),enabled:true,threshold:Number(e.target.value)})}>
        {[2,3,4,5].map(n=><option key={n}>{n}</option>)}</select></label>}
      {saved&&<p role="status">{t('Adopt.saved')} · <Link className="underline" href="/workspace/agents">{t('Learn.assign')}</Link></p>}
      {error}
    </>}
    {data.review && <Link className="font-medium underline" href="/workspace/atlas">Atlas · {t('Flow.waiting')}</Link>}
    {data.enabled && data.suggestions.length===0 && !data.review && <p>{t('Signals.clear')}</p>}
    {data.suggestions.map(({task,previous,name,agent,expected,revision})=><div key={task} className="grid gap-2 border-t pt-3">
      <p>{t('Signals.repeated',{agent:name??t('Agents.defaultName'),count:data.threshold})}</p>
      <div className="flex flex-wrap gap-3 text-xs">
        {[previous,task].map((id,i)=><Link key={id} prefetch={false} className="underline" href={'/workspace/tasks/'+id+'#history'}>{t('Playback.receipt')} {i+1}</Link>)}
        <a className="font-semibold underline" href={'/workspace/practice#proposal-'+task}>{t('Signals.inspect')}</a>
      </div>
      {!compact&&<details data-skill-review="" className="rounded-xl bg-muted p-3">
        <summary className="cursor-pointer font-semibold">{t('Adopt.title')}</summary>
        <p className="my-3">{t('Adopt.help')}</p>
        <form className="grid gap-3" onSubmit={e=>{
          e.preventDefault();
          const fields=new FormData(e.currentTarget);
          run({action:'reviewSkill',id:task,previous,agent,revision,skill:{name:String(fields.get('name')),instructions:String(fields.get('instructions'))}},()=>notice(true));
        }}>
          <label>{t('Agents.name')}<Input name="name" required maxLength={60} defaultValue={t('Adopt.name')}/></label>
          <label>{t('Agents.instructions')}<Textarea name="instructions" required maxLength={2000} rows={4} defaultValue={t('Evaluate.suggestion',{expected})}/></label>
          <div className="flex flex-wrap gap-2">
            <Button className="h-auto min-h-10 whitespace-normal py-2" disabled={pending}>{t('Adopt.save')}</Button>
            <Button type="button" variant="outline" disabled={pending} onClick={()=>run({action:'reviewSkill',id:task,agent,previous,revision,skill:null})}>{t('Learn.dismiss')}</Button>
          </div>
        </form>
      </details>}
    </div>)}
  </section>;
}
