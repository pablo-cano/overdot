import {Latency} from '@/components/tasks/latency';
import {ModelAdvice} from '@/components/model-advice';
import {mayManage} from '@overdot/core';
import {platformActivity,modelRecords} from '@overdot/db/workspace';
import { TimeBar } from '@/components/visual/time-bar';
import { monitor } from '@overdot/db/workspace';
import { ArrowUpRight, RefreshCw } from 'lucide-react';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { getDatabase, requireWorkspace } from '@/server/context';
import { TaskStatus } from '@/components/tasks/status';
import { Button } from '@/components/ui/button';

export default async function MonitorPage() {
  const {ownerId,scope,operator,invalidSelection}=await requireWorkspace();
  if (invalidSelection) notFound();
  const personal=scope.role==='personal' && scope.actorId===ownerId;
  const [t,{telemetry,pulse,week,queue,rows},locale,activity,records]=await Promise.all([
    getTranslations(),monitor(getDatabase(),ownerId,personal,operator),getLocale(),
    mayManage(scope)?platformActivity(getDatabase(),ownerId,scope.actorId):undefined,
    mayManage(scope)?modelRecords(getDatabase(),ownerId):undefined,
  ]);
  const date=new Intl.DateTimeFormat(locale,{month:'short',day:'numeric',timeZone:'UTC'});
  const scale=Math.max(1,...week.map(d=>d.done+d.failed));
  const seconds=(n:number|null|undefined)=>n==null?'—':t('Playback.seconds',{n:Math.round(n*1000)/1000});
  const metrics=[
    [t('Trends.active'),week[0]?.active],[t('Order.ready'),queue?.count],[t('Monitor.queue'),seconds(queue?.age)],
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
    {activity&&!!(activity.calls.length||activity.devices.length)&&<section className="grid gap-3 rounded-xl border p-4">
     <h2 className="text-lg font-semibold">{t('Developer.log')} · 24 h</h2>
     {activity.calls.map(row=><div key={row.id} className="grid gap-1 border-t pt-2 sm:grid-cols-2"><strong>{row.label} · {row.id.slice(0,8)}</strong>
     <p>{t('IntegrationsLog.summary',{count:row.calls,errors:row.errors})}</p><code>{row.last} · HTTP {row.status}</code><time>{row.at.slice(0,19)} UTC</time></div>)}
     <Link href="/workspace/settings#developer" className="underline">{t('Developer.title')} ↗</Link>
     {!!activity.devices.length&&<h3 className="font-medium">{t('Paired.title')}</h3>}
     {activity.devices.map(row=><Link className="underline" key={row.id} href={'/workspace/tasks?view=office#flow-'+row.flow}>{row.label} · {row.task.slice(0,8)} · {t(`Flow.${row.state}`)}</Link>)}
    </section>}
    {records&&<ModelAdvice records={records}/>}
    <dl className="flex flex-wrap gap-3">
      {metrics.map(([label,value])=><div key={label} className="min-w-40 flex-1 rounded-xl border p-4">
        <dt className="text-muted-foreground">{label}</dt>
        <dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd>
      </div>)}
    </dl>
    {telemetry&&<dl className="grid gap-3 sm:grid-cols-2">
      {t('Monitor.process').split(' · ').map((title,i)=><div className="rounded-xl border p-3" key={title}>
        <dt>{title}</dt><dd className="tabular-nums">{[seconds(telemetry.cpu), ...[telemetry.rss,telemetry.size].map(n=>(n/1048576).toFixed(1)+' MiB'),telemetry.slots][i]}</dd>
      </div>)}
      <div className="rounded-xl border p-3"><dt>{t('Monitor.heap')}</dt><dd>{(telemetry.heap/1048576).toFixed(1)} MiB</dd></div>
      {!telemetry.workers.length&&<div><dt>{t('Monitor.worker')}</dt><dd>—</dd></div>}
      {telemetry.workers.map((worker,i)=><div className="rounded-xl border p-3 tabular-nums" key={i}>
        <dt>{t('Monitor.worker')} {i+1} · {seconds(worker.age)}</dt>
        <dd>{t('Trends.active')} {worker.active}/{worker.capacity} · CPU {seconds(worker.cpu)}</dd>
        <dd>RSS {(worker.rss/1048576).toFixed(1)} MiB · {t('Monitor.workerHeap')} {(worker.heap/1048576).toFixed(1)} MiB</dd>
        <dd>{t('Monitor.lag')} {worker.lag===null?'—':worker.lag.toFixed(1)+' ms'}</dd>
      </div>)}
    </dl>}
    {week.some(d=>d.done>0)&&<Latency days={week}/>}
    <section data-week="" className="grid gap-3 rounded-xl border p-4">
      <h2 className="font-semibold">{t('Trends.weekly')}</h2>
      <p className="text-xs leading-relaxed text-muted-foreground">{t('Trends.info')}</p>
      <div className="grid gap-2 text-xs tabular-nums">
        {week.map(d=><div key={d.day} className="grid items-center gap-x-3 gap-y-1 border-t pt-2 sm:grid-cols-[5rem_1fr_2fr]">
          <time dateTime={d.day} className="font-medium">{date.format(new Date(d.day))}</time>
          <div className="flex h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
            <span className="bg-brand-accent" style={{width:`${100*d.done/scale}%`}}/>
            <span className="bg-danger" style={{width:`${100*d.failed/scale}%`}}/>
          </div>
          <p className="flex flex-wrap gap-x-3 gap-y-1">
            <span>{t('Tasks.status.completed')} {d.done}</span><span>{t('Tasks.status.failed')} {d.failed}</span>
            <span>{t('Trends.median')} {seconds(d.median)}</span><span>p95 {seconds(d.p95)}</span><span>p99 {seconds(d.p99)}</span><span>{t('Trends.peak')} {d.peak}</span>
          </p>
        </div>)}
      </div>
    </section>
    <p>{t('Monitor.hint')}</p>
    <p className="text-muted-foreground">{t('Monitor.scope')}</p>
    {rows.map(({id,title,state,time,usage,review,event,admission,signal,route})=>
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
          {route&&mayManage(scope)&&<span className="block">{t('Team.routing')} · {t('Team.mode').split(' · ')[['manual','quality','speed','cost','balanced'].indexOf(route.mode)]} · {route.original} / {route.candidate} → {route.model} · {t('ModelAdvice.sample')} {route.matched}</span>}
          {signal&&<strong className="block">{t(`Monitor.${signal}`)}</strong>}
          {admission && mayManage(scope) && <span className="block">
            {admission.reason ? t('Team.blocked') : t('Team.admission')} · {admission.reason==='unknown'?t('Intervals.unknown'):admission.reason && (t('Team.fields')+' · '+t('Team.extended')).split(' · ')[['requests','minutes','retries','children','tools','slots','tokens','cents','rate','inputTokens','outputTokens','sharedRequests','recoveries'].indexOf(admission.reason)]}
            {admission.rules.map(rule=>' · '+(t('Team.targets')+' · '+t('Team.extra')).split(' · ')[['workspace','agent','project','task','workflow','blueprint','application'].indexOf(rule.scope)]+' v'+rule.revision)}
          </span>}
          {t('Playback.requests')} · {usage.requests}　{t('Playback.tokens')} · {usage.tokens??'—'}
          {usage.requests>0 && ' · '+(usage.coverage===null?t('Intervals.unknown'):t('Intervals.complete',{n:usage.complete,total:usage.records}))}
        </span>
      </Link>
      <TimeBar id={id} time={time}/>
      </article>)}
  </section>;
}
