'use client';

import { receipt, metered, type ReportMetadata, type TaskSnapshot } from '@overdot/core';
import { ArrowLeft, ArrowRight, CirclePause, Play, Radio, SkipForward } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Story } from '../visual/story';
import { LocalTimestamp } from '../local-timestamp';
import { Button } from '../ui/button';
import { taskEventKeys, taskFailureKeys, TaskStatus } from './status';

export function RunHistory({ task, reports, zone }: { task: TaskSnapshot; reports: ReportMetadata[]; zone?: string }) {
  const t = useTranslations();
  const labels = useTranslations('Playback');
  const [cursor, seek] = useState<string>();
  useEffect(()=>{
    function follow(){
    const event=location.hash.slice(1);
    if (/^[we]\d+$/.test(event)) {
      seek(event);
      document.getElementById('history')?.scrollIntoView();
    }
    }
    follow();
    addEventListener('hashchange',follow);
    return ()=>removeEventListener('hashchange',follow);
  },[]);
  const [playing, toggle] = useState(false);
  useEffect(()=>{
    const suspend=()=>{if(document.hidden)toggle(false);};
    document.addEventListener('visibilitychange',suspend);
    return ()=>document.removeEventListener('visibilitychange',suspend);
  },[]);
  const [speed, setSpeed] = useState(1);
  const entries = [
    ...task.events.map(e => ({
      id: 'e'+e.id, at: e.createdAt, text: t(`Tasks.event.${taskEventKeys[e.kind]}`) +
        (e.attemptNumber ? ' · #'+e.attemptNumber : '') + (e.failure ? ' · '+t(`Tasks.failure.${taskFailureKeys[e.failure]}`) : ''),
      blocked: ['approval_requested','waiting_dependencies','retry_scheduled','failed','execution_expired'].includes(e.kind), link: '',
    })),
    ...(task.workflow ?? []).map(w => ({
      id: 'w'+w.revision, at: w.createdAt,
      text: t('Flow.step',{number:w.step})+' · '+labels(w.kind)+' · '+t('Evaluate.version',{n:w.revision}) +
        (w.result ? ' · '+t(`Reliability.${w.result}`) : '') + (w.reviewer ? ' · '+t('Handoff.reviewer') : ''),
      blocked: ['held','review','blocked','failed'].includes(w.kind),
      link: w.next === task.id ? w.source ?? '' : w.next ?? '',
    })),
    ...task.children.flatMap(child => [
      {id:'d'+child.id, at:child.createdAt, text:t('Tasks.event.delegated')+' · '+child.title, link:child.id, blocked:false},
      ...(child.finishedAt ? [{id:'f'+child.id, at:child.finishedAt, text:child.title, link:child.id, blocked:child.state==='failed'}] : []),
    ]),
    ...reports.map(r=>({id:'r'+r.id, at:r.createdAt, text:r.format.toUpperCase()+' · #'+r.attempt+' · '+r.sha256.slice(0,12), link:'#report-'+r.id, blocked:false})),
  ].sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
  const events = [...new Map(entries.map(e=>[e.id,e])).values()];
  const i = cursor ? events.findIndex(e=>e.id===cursor) : events.length-1;
  const event = events[i];
  const next = events[i+1]?.id;
  useEffect(()=>{
    if (!playing) return;
    if (!next || i<0) { toggle(false); return; }
    const timer = setTimeout(()=>seek(next), 1500/speed);
    return ()=>clearTimeout(timer);
  },[playing,next,speed,i]);
  const jump = (id?:string) => { toggle(false); seek(id); };
  const blocker = events.slice(i+1).find(e=>e.blocked) ?? events.find(e=>e.blocked);
  const {sums,elapsed,incomplete}=receipt(task);
  const totals=metered(task);
  const durations={elapsed,...sums};
  const seconds=(value:number)=>t('Playback.seconds',{n:value/1000});
  const unknown=task.codingRequests.some(r=>r.state==='uncertain') ||
    task.attempts.some(a=>a.dispatchedAt && !a.checkpointAt && a.failure==='interrupted') ||
    task.research.some(r=>r.state==='uncertain');
  return <section id="history" className="mb-5 grid min-w-0 gap-4 rounded-2xl border bg-card p-5 text-sm [overflow-wrap:anywhere]">
    {task.workflow?.length?<Link className="underline" href="/workspace/tasks#workflows">{t("ReplayStep.title")}</Link>:null}
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-xl font-semibold tracking-tight">{labels('receipt')}</h2>
      <TaskStatus state={task.state} />
    </div>
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {(['elapsed','queue','active','human','retry','dependency','scheduled','gap'] as const).map(key=><div key={key}>
        <dt className="text-muted-foreground">{key==='queue'||key==='active'||key==='human'?labels(key):t(`Intervals.${key}`)}</dt>
        <dd data-duration={key} className="font-semibold tabular-nums">{elapsed===null || (incomplete && !durations[key] && key!=='elapsed') ? '—' : seconds(durations[key]!)}</dd>
      </div>)}
      <div><dt>{t('Tasks.attempts')}</dt><dd>{task.attemptCount}</dd></div>
      <div><dt>{labels('requests')}</dt><dd>{totals.requests}</dd></div>
      <div><dt>{labels('tokens')}</dt><dd>{totals.tokens ?? '—'}{totals.missing>0 && ' · '+labels('partial')}</dd></div>
      <div><dt>{t('Intervals.calls')}</dt><dd>{totals.calls || '—'}</dd></div>
    </dl>
    {totals.requests>0 && <p>{totals.coverage===null ? t('Intervals.unknown') : t('Intervals.complete',{n:totals.complete,total:totals.records})} · {t('Intervals.aggregates')} {totals.aggregates}</p>}
    {incomplete && task.finishedAt && <p>{t('Intervals.gaps')}</p>}
    <div className="flex flex-wrap gap-3 text-xs">
      <a className="underline" href="#attempts-heading">{t('Collaboration.toolUsage',{used:task.toolUses,limit:task.toolLimit})}</a>
      <Link prefetch={false} className="underline" href={'/workspace/map?task='+task.id}>{t('Workspace.map')}</Link>
    </div>
    {unknown && <p role="status" className="rounded-lg bg-sidebar p-3">{labels('unknown')}</p>}
    {task.attempts.length>1 && <details>
      <summary className="cursor-pointer font-semibold">{labels('compare')}</summary>
      {task.attempts.map(a=>{
        const m=metered(task,a.number);
        return <div key={a.number} className="mt-2 flex flex-wrap items-center gap-3 border-t pt-2">
          <span>#{a.number}</span><TaskStatus state={a.state}/>
          {a.finishedAt && seconds(Date.parse(a.finishedAt)-Date.parse(a.startedAt))}
          <span>{labels('requests')} · {m.requests}</span><span>{labels('tokens')} · {m.tokens ?? '—'}</span>
        </div>;
      })}
    </details>}
    {events.length>0&&<div onClickCapture={()=>toggle(false)}>
      <Story key={task.id+events.length} label={t('Visual.replay')} story={{
        schema:1,run:'replay-'+task.id,revision:events.length,
        frames:events.map((entry,n)=>({
          key:entry.id,kind:'fact',title:entry.text,refs:[task.id,entry.id],
          label:entry.blocked?t('Visual.attention'):t('Visual.fact'),
          text:task.objective,
          href:entry.link?(entry.link.startsWith('#')?entry.link:'/workspace/tasks/'+entry.link+'#history'):'#'+entry.id,
          visual:<div className="grid gap-3 rounded-xl bg-muted/50 p-4">
            <LocalTimestamp value={entry.at} configuredTimeZone={zone}/>
            {events.slice(Math.max(0,n-1),n+2).map(item=><div key={item.id} className={'flex items-start gap-2 '+(item===entry?'font-semibold':'text-muted-foreground')}>
              <span className={'mt-1.5 size-2 shrink-0 rounded-full '+(item.blocked?'bg-amber-500':item===entry?'bg-emerald-500':'bg-muted-foreground/50')}/>
              {item.text}
            </div>)}
          </div>
        }))
      }}/>
    </div>}
    <div className="rounded-xl bg-sidebar p-3" data-playback="">
      <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
        <h3>{labels('history')}</h3>
        <span className="text-xs tabular-nums">{cursor ? labels('past') : labels('live')} · {i+1}/{events.length}</span>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{labels('gap')}</p>
      {event ? <div className="my-3 grid gap-1" aria-live="polite">
        <strong>{event.text}</strong>
        <LocalTimestamp value={event.at} configuredTimeZone={zone} />
        {event.link && <Link prefetch={false} className="underline" href={event.link.startsWith('#') ? event.link : '/workspace/tasks/'+event.link}>{labels('evidence')}</Link>}
      </div> : <p>{labels('missing')}</p>}
      <div className="mt-2 flex flex-wrap gap-1.5">
        <Button size="sm" disabled={events.length<2} onClick={()=>{
          if (!playing && (!cursor || !next || !event)) seek(events[0]?.id);
          toggle(!playing);
        }}>{playing ? <CirclePause/> : <Play/>}{labels(playing ? 'pause':'play')}</Button>
        <Button size="sm" variant="outline" aria-label={labels('previous')} disabled={i<=0} onClick={()=>jump(events[i-1]?.id)}><ArrowLeft/></Button>
        <Button size="sm" variant="outline" aria-label={labels('next')} disabled={!next} onClick={()=>jump(next)}><ArrowRight/></Button>
        <Button size="sm" variant="outline" aria-label={labels('speed')+' '+speed+'×'} onClick={()=>setSpeed(speed===2 ? 0.5 : speed*2)}>{speed}×</Button>
        <Button size="sm" variant="outline" disabled={!blocker} onClick={()=>jump(blocker?.id)}><SkipForward/>{labels('blocker')}</Button>
        <Button size="sm" variant="outline" disabled={!cursor} onClick={()=>jump()}><Radio/>{labels('live')}</Button>
      </div>
      <details className="mt-3"><summary className="cursor-pointer">{t('Tasks.activity')}</summary>
        <ol className="mt-2 max-h-60 overflow-auto">{events.map((e,n)=><li key={e.id} id={e.id}>
          <button type="button" className="w-full rounded-lg p-2 text-start hover:bg-card aria-current:bg-card" aria-current={i===n} onClick={()=>jump(e.id)}>{n+1} · {e.text}</button>
        </li>)}</ol>
      </details>
    </div>
  </section>;
}
