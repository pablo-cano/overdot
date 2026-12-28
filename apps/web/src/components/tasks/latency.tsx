'use client';
import {useLocale,useTranslations} from 'next-intl';
import {useState} from 'react';
import {Button} from '../ui/button';

type Day={day:string;median:number|null;p95:number|null;p99:number|null;done:number};
export function Latency({days}:{days:Day[]}){
  const t=useTranslations();
  const [metric,select]=useState<'p95'|'p99'>('p95');
  const date=new Intl.DateTimeFormat(useLocale(),{day:'numeric',month:'short',timeZone:'UTC'});
  const scale=Math.max(.001,...days.map(d=>d[metric]??0));
  const seconds=(n:number|null)=>n===null?'—':t('Playback.seconds',{n:Math.round(n*1000)/1000});
  return <section className="grid min-w-0 gap-3 rounded-xl border p-4">
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="me-auto font-semibold">{t('Factory.tail')}</h2>
      {(['p95','p99'] as const).map(m=><Button key={m} size="sm" variant={metric===m?'default':'outline'}
        aria-pressed={metric===m} onClick={()=>select(m)}>{m}</Button>)}
    </div>
    <p className="text-xs text-muted-foreground">{t('Factory.tailHint')}</p>
    <ol className="grid gap-3 text-xs tabular-nums" aria-live="polite">
      {days.map(d=><li key={d.day} className="grid items-center gap-2 sm:grid-cols-[5rem_1fr_15rem]">
        <time dateTime={d.day}>{date.format(new Date(d.day))}</time>
        <div aria-hidden className="h-3 overflow-hidden rounded-sm bg-muted">
          <div className="h-full bg-brand-accent/50" style={{width:100*(d[metric]??0)/scale+'%'}}>
            <div className="h-full bg-primary" style={{width:d[metric]?100*(d.median??0)/d[metric]+'%':'0%'}}/>
          </div>
        </div>
        <span>{t('Trends.median')} {seconds(d.median)} · {metric} {seconds(d[metric])}</span>
      </li>)}
    </ol>
  </section>;
}
