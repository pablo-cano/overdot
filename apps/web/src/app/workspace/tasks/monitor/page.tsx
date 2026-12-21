import { TimeBar } from '@/components/visual/time-bar';
import { monitor } from '@overdot/db/workspace';
import { ArrowUpRight, RefreshCw } from 'lucide-react';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { getDatabase, requireWorkspace } from '@/server/context';
import { TaskStatus } from '@/components/tasks/status';
import { Button } from '@/components/ui/button';

export default async function MonitorPage() {
  const {ownerId,scope,operator,invalidSelection}=await requireWorkspace();
  if (invalidSelection) notFound();
  const personal=scope.role==='personal' && scope.actorId===ownerId;
  const [t,{pulse,queue,rows}]=await Promise.all([getTranslations(),monitor(getDatabase(),ownerId,personal,operator)]);
  const seconds=(n:number|null|undefined)=>n==null?'—':t('Playback.seconds',{n:Math.round(n*1000)/1000});
  const metrics=[
    [t('Playback.queue'),queue?.count],[t('Monitor.queue'),seconds(queue?.age)],
    ...(personal && operator?[[t('Monitor.fresh'),seconds(pulse)]]:[]),
  ];
  return <section data-monitor="" className="mx-auto grid max-w-5xl gap-5 p-5 text-sm [overflow-wrap:anywhere] sm:p-10">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <Link href="/workspace/tasks?view=office" className="font-medium hover:underline">← {t('Office.title')}</Link>
      <Button variant="outline" asChild><a href="/workspace/tasks/monitor"><RefreshCw/>{t('Office.refresh')}</a></Button>
    </div>
    <div>
      <p className="mb-1 font-medium text-muted-foreground">{t('Monitor.title')}</p>
      <h1 className="text-3xl font-semibold tracking-tight">{t('Monitor.why')}</h1>
    </div>
    <dl className="flex flex-wrap gap-3">
      {metrics.map(([label,value])=><div key={label} className="min-w-40 flex-1 rounded-xl border p-4">
        <dt className="text-muted-foreground">{label}</dt>
        <dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd>
      </div>)}
    </dl>
    <p>{t('Monitor.hint')}</p>
    <p className="text-muted-foreground">{t('Monitor.scope')}</p>
    {rows.map(({id,title,state,time,usage,review,event})=>
      <article key={id} className="grid min-w-0 gap-3 rounded-xl border bg-card p-4">
      <Link prefetch={false} href={'/workspace/tasks/'+id+'#'+(event??'history')}
        className="grid gap-3 hover:underline">
        <span className="flex flex-wrap items-center gap-2 font-semibold">{title}<TaskStatus state={state}/><ArrowUpRight className="ms-auto size-4"/></span>
        <span className="flex flex-wrap gap-x-5 gap-y-2 tabular-nums">
          <strong>{t('Intervals.elapsed')} · {seconds(time.elapsed===null?null:time.elapsed/1000)}</strong>
          {(['queue','active','retry','human','dependency','scheduled','gap'] as const).map(key=>time.sums[key]>0?
            <span key={key}>{key==='queue'||key==='active'||key==='human'?t(`Playback.${key}`):t(`Intervals.${key}`)} · {seconds(time.sums[key]/1000)}</span>:null)}
          {review!==null && <span>{t('Monitor.review')} · {seconds(review/1000)}</span>}
        </span>
        <span className="text-xs text-muted-foreground">
          {t('Playback.requests')} · {usage.requests}　{t('Playback.tokens')} · {usage.tokens??'—'}
          {usage.requests>0 && ' · '+(usage.coverage===null?t('Intervals.unknown'):t('Intervals.complete',{n:usage.complete,total:usage.records}))}
        </span>
      </Link>
      <TimeBar id={id} time={time}/>
      </article>)}
  </section>;
}
