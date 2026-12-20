'use client';

import { isTaskActive, type ReportMetadata, type TaskSnapshot } from '@overdot/core';
import { ArrowLeft, ArrowRight, CirclePause, Play, Radio, SkipForward } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { LocalTimestamp } from '../local-timestamp';
import { Button } from '../ui/button';
import { taskEventKeys, taskFailureKeys, TaskStatus } from './status';

function receipt(task: TaskSnapshot) {
  const sums = { queue: 0, active: 0, human: 0 };
  let mode: keyof typeof sums | undefined;
  let previous: number | undefined;
  let incomplete = !task.events.length;
  for (const e of task.events) {
    const at = Date.parse(e.createdAt);
    if (previous !== undefined && at < previous) incomplete = true;
    if (previous !== undefined && mode) sums[mode] += Math.max(0, at - previous);
    previous = at;
    switch (e.kind) {
      case 'queued': case 'approval_granted': case 'dependencies_ready': mode = 'queue'; break;
      case 'started': mode = 'active'; break;
      case 'approval_requested': mode = 'human'; break;
      case 'delegated': case 'checkpoint_saved': case 'cancel_requested': break;
      default: mode = undefined;
    }
  }
  return { sums, incomplete };
}

function metered(task: TaskSnapshot, attempt?: number) {
  const entries = task.codingMode === 'gateway'
    ? task.codingRequests.filter(a => !attempt || a.attempt === attempt).map(a => ({ count: 1, usage: a.usage }))
    : task.attempts.filter(a => !attempt || a.number === attempt).map(a => ({ count: a.modelRequests, usage: a.usage }));
  let requests = 0, tokens = 0, reported = false, partial = false;
  for (const { count, usage } of entries) {
    requests += count;
    if (usage?.inputTokens != null || usage?.outputTokens != null) reported = true;
    tokens += (usage?.inputTokens ?? 0) + (usage?.outputTokens ?? 0);
    if (count && (usage?.inputTokens == null || usage?.outputTokens == null || count > 1)) partial = true;
  }
  return { requests, tokens: reported ? tokens : '—', partial };
}

export function RunHistory({ task, reports, zone }: { task: TaskSnapshot; reports: ReportMetadata[]; zone?: string }) {
  const t = useTranslations();
  const labels = useTranslations('Playback');
  const [cursor, seek] = useState<string>();
  const [playing, toggle] = useState(false);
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
  const {sums,incomplete}=receipt(task);
  const totals=metered(task);
  const terminal=!isTaskActive(task.state);
  const seconds=(value:number)=>t('Playback.seconds',{n:Math.round(value/100)/10});
  const unknown=task.codingRequests.some(r=>r.state==='uncertain') ||
    task.attempts.some(a=>a.dispatchedAt && !a.checkpointAt && a.failure==='interrupted') ||
    task.research.some(r=>r.state==='uncertain');
  return <section id="history" className="mb-5 grid min-w-0 gap-4 rounded-2xl border bg-card p-5 text-sm [overflow-wrap:anywhere]">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-xl font-semibold tracking-tight">{labels('receipt')}</h2>
      <TaskStatus state={task.state} />
    </div>
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {(['queue','active','human'] as const).map(key=><div key={key}>
        <dt className="text-muted-foreground">{labels(key)}</dt>
        <dd className="font-semibold tabular-nums">{terminal && !incomplete && sums[key] ? seconds(sums[key]) : '—'}</dd>
      </div>)}
      <div><dt>{t('Tasks.attempts')}</dt><dd>{task.attemptCount}</dd></div>
      <div><dt>{labels('requests')}</dt><dd>{totals.requests}</dd></div>
      <div><dt>{labels('tokens')}</dt><dd>{totals.tokens}{totals.partial && ' · '+labels('partial')}</dd></div>
    </dl>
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
          <span>{labels('requests')} · {m.requests}</span><span>{labels('tokens')} · {m.tokens}</span>
        </div>;
      })}
    </details>}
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
        <ol className="mt-2 max-h-60 overflow-auto">{events.map((e,n)=><li key={e.id}>
          <button type="button" className="w-full rounded-lg p-2 text-start hover:bg-card aria-current:bg-card" aria-current={i===n} onClick={()=>jump(e.id)}>{n+1} · {e.text}</button>
        </li>)}</ol>
      </details>
    </div>
  </section>;
}
