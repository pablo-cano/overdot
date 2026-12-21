'use client';

import type { learningSignals } from '@overdot/db/workspace';
import { Lightbulb } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { Button } from './ui/button';
import { useFlow } from './flows';

export function LearningReview({data,compact=false}:{data:Awaited<ReturnType<typeof learningSignals>>;compact?:boolean}) {
  const t=useTranslations();
  const {run,pending,error}=useFlow();
  if (compact && !data.review && !data.suggestions.length) return null;
  return <section data-signals="" className="mb-3 grid min-w-0 gap-3 rounded-xl border bg-card p-4 text-sm [overflow-wrap:anywhere]">
    <h2 className="flex items-center gap-2 font-semibold"><Lightbulb className="size-4"/>{t('Signals.title')}</h2>
    {!compact && <>
      <p className="leading-6 text-muted-foreground">{t('Signals.help')}</p>
      <Button variant="outline" aria-pressed={data.enabled} disabled={pending} className="h-auto min-h-10 justify-self-start whitespace-normal"
        onClick={()=>run({action:'signals',id:crypto.randomUUID(),enabled:!data.enabled})}>{t(data.enabled?'Signals.disable':'Signals.enable')}</Button>
      {error}
    </>}
    {data.review && <Link className="font-medium underline" href="/workspace/atlas">Atlas · {t('Flow.waiting')}</Link>}
    {data.enabled && data.suggestions.length===0 && !data.review && <p>{t('Signals.clear')}</p>}
    {data.suggestions.map(({task,previous,name})=><div key={task} className="grid gap-2 border-t pt-3">
      <p>{t('Signals.miss',{agent:name??t('Agents.defaultName')})}</p>
      <div className="flex flex-wrap gap-3 text-xs">
        {[previous,task].map((id,i)=><Link key={id} prefetch={false} className="underline" href={'/workspace/tasks/'+id+'#history'}>{t('Playback.receipt')} {i+1}</Link>)}
        <a className="font-semibold underline" href={'/workspace/practice#proposal-'+task}>{t('Signals.inspect')}</a>
      </div>
    </div>)}
  </section>;
}
