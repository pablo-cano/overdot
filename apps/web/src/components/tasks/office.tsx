'use client';
import { ProgressWarning } from './progress-warning';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { isTaskActive, metered, receipt } from '@overdot/core';
import { ArrowRight, BellRing, Building2, CircleAlert, Clock3, GitBranch, List, Play, RotateCw, X } from 'lucide-react';
import { AgentAvatar } from '../agent-avatar';
import { LocalTimestamp } from '../local-timestamp';
import { Button } from '../ui/button';
import { approvalHref } from '@/lib/activity-links';
import { TaskStatus, taskEventKeys } from './status';
import { useTask } from './linked-task-activity';
import { Recall } from './lessons';
import type { OfficeData, OfficeProps } from './office-loader';

type Row = OfficeData['rows'][number];

function Inspector({row, at, manage, next, pulse}:{row:Row;at:string;manage:boolean;next?:Row;pulse:boolean}) {
  const t=useTranslations();
  const task=useTask(row.id,true,at);
  const transfer=useRef<HTMLAnchorElement>(null);
  const recent=task && task.workflow?.filter(w=>w.result==='checked').at(-1);
  useEffect(()=>{
    if(!pulse || !next || !transfer.current || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    let cancelled=false;
    let stop:(()=>void)|undefined;
    import('animejs/animation').then(({animate})=>{
      if(cancelled || !transfer.current || document.hidden)return;
      const move=animate(transfer.current,{opacity:[.5,1],translateX:[-6,0],duration:450,ease:'outQuad'});
      stop=()=>move.revert();
    }).catch(()=>{});
    return ()=>{cancelled=true;stop?.();};
  },[pulse,next?.id]);
  const totals=task && metered(task);
  const elapsed=task && receipt(task,at).elapsed;
  return <div className="mt-3 grid gap-3 border-t pt-3">
    {row.kind && <p>{t('Office.last')} · {t(`Tasks.event.${taskEventKeys[row.kind]}`)}</p>}
    {row.expires && <p>{t('Office.expires')} · <LocalTimestamp value={new Date(row.expires).toISOString()}/></p>}
    {next && <a data-transfer="" ref={transfer} className="rounded-lg border p-3 font-medium hover:underline" href={'/workspace/tasks/'+next.id+'#history'}>
      {t('Playback.handoff')} · {row.name??t('Agents.defaultName')} → {next.name??t('Agents.defaultName')} · {next.title}
    </a>}
    {recent && <a className="underline" href={'/workspace/tasks/'+row.id+'#w'+recent.revision}>{t('Visual.checked')} · {t('Flow.step',{number:recent.step})}</a>}
    <p>{t('Visual.next')} · {row.blocked?t('Playback.blocked'):row.held?t('Playback.held'):row.pending?t('Activity.review'):next?t('Playback.handoff'):isTaskActive(row.state)?t('Visual.follow'):t('Playback.evidence')}</p>
    {row.source && <Link prefetch={false} href={'/workspace/tasks/'+row.source} className="rounded-xl bg-sidebar p-3 hover:underline">
      {row.sourceName ?? t('Agents.defaultName')} → {row.name ?? t('Agents.defaultName')}
      {row.step && ' · '+t('Flow.step',{number:row.step})}
      {row.reviewer && ' · '+t('Handoff.reviewer')}
      <span className="block">{t('Playback.evidence')}</span>
    </Link>}
    {task === null ? <p>{t('Playback.missing')}</p> : task && <>
      <ProgressWarning task={task}/>
      <p>{t('Office.elapsed')} · {elapsed==null?'—':t('Playback.seconds',{n:elapsed/1000})}</p>
      <p>{t('Collaboration.toolUsage',{used:task.toolUses,limit:task.toolLimit})}</p>
      <p>{t('Playback.requests')} · {totals?.requests} / {t('Playback.tokens')} · {totals?.tokens ?? '—'}</p>
      {!!totals?.requests && <p>{totals.coverage===null ? t('Intervals.unknown') : t('Intervals.complete',{n:totals.complete,total:totals.records})}</p>}
      {task.attempts.map(a=><Recall key={a.number} items={a.recall}/>)}
    </>}
    <div className="flex flex-wrap gap-2">
      {task?.workflow?.length?<a className="underline" href="#workflows">{t('ReplayStep.title')}</a>:null}
      {manage && (row.flow || row.pending) && !row.expired && <Button asChild size="sm">
        <Link prefetch={false} href={row.flow ? '/workspace/approvals#flow-'+row.flow : approvalHref(row.id)}>{t('Activity.review')}</Link>
      </Button>}
      <Button asChild size="sm" variant="outline"><Link prefetch={false} href={'/workspace/tasks/'+row.id}>{t('Approvals.openTask')}</Link></Button>
      <Button asChild size="sm" variant="outline"><Link prefetch={false} href={'/workspace/map?task='+row.id}>{t('Workspace.map')}</Link></Button>
    </div>
  </div>;
}

export default function Office({data,agents,projects,filters,scope,manage}:OfficeProps) {
  const t=useTranslations();
  const o=useTranslations('Office');
  const router=useRouter();
  const [compact,mode]=useState(false);
  const [selected,select]=useState('');
  const [picked,pick]=useState('');
  const [seen,mark]=useState(0);
  const [stale,flag]=useState(false);
  const inspector=useRef<HTMLElement>(null);
  const opener=useRef<HTMLButtonElement|null>(null);
  const key='office.'+scope+'.'+JSON.stringify(filters);
  const bucket=new Map<string,Row[]>();
  for (const row of data.rows) {
    if (!bucket.has(row.agent)) bucket.set(row.agent,[]);
    bucket.get(row.agent)!.push(row);
  }
  const moving=(row:Row)=>isTaskActive(row.state)||!!row.flow;
  const staff=agents.filter(a=>(!filters.agent || a.id===filters.agent)&&(!(filters.q||filters.project)||bucket.has(a.id)));
  staff.sort((a,b)=>Number(!!bucket.get(b.id)?.[0]?.pending)-Number(!!bucket.get(a.id)?.[0]?.pending));
  const person=staff.find(a=>a.id===selected);
  const mine=bucket.get(selected)??[];
  const row=mine.find(r=>r.id===picked)??mine[0];
  const next=row && data.rows.filter(r=>r.source===row.id).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))[0];
  const last=useRef<{at:number;task?:string;next?:string}>(undefined);
  const [transition,signal]=useState('');
  useEffect(()=>{
    const prior=last.current;
    const at=Date.parse(data.at);
    last.current={at,task:row?.id,next:next?.id};
    if(!prior || !row || !next || prior.task!==row.id || prior.next===next.id ||
      Date.parse(next.at)<=prior.at || at-prior.at>15000 || document.hidden || !navigator.onLine){signal('');return;}
    const stamp='office.handoff.'+scope+'.'+next.id;
    try{
      if(sessionStorage.getItem(stamp))return;
      sessionStorage.setItem(stamp,'1');
      signal(next.id);
    }catch{}
  },[data.at,scope,row?.id,next?.id]);
  const groups=new Map<string,typeof staff>();
  for (const a of staff) {
    const project=filters.project ?? (bucket.get(a.id)??[]).find(r=>r.project)?.project ?? '';
    if (!groups.has(project)) groups.set(project,[]);
    groups.get(project)!.push(a);
  }
  useEffect(()=>{
    try {
      mark(Number(sessionStorage.getItem(key))||0);
      select(sessionStorage.getItem('desk.'+key)??'');
      pick(sessionStorage.getItem('row.'+key)??'');
    } catch {}
  },[key]);
  useEffect(()=>{
    flag(false);
    const timer=setTimeout(()=>flag(true),30000);
    return ()=>clearTimeout(timer);
  },[data.at]);
  const open=(id:string, task:string, trigger:HTMLButtonElement)=>{
    select(id);pick(task);opener.current=trigger;
    try{sessionStorage.setItem('desk.'+key,id);sessionStorage.setItem('row.'+key,task);}catch{}
    if (id) requestAnimationFrame(()=>inspector.current?.focus());
  };
  const relevant=data.rows.filter(moving);
  const decisions=relevant.filter(r=>r.pending);
  const latest=data.rows.reduce((max,r)=>Math.max(max,Date.parse(r.changed)),0);
  const changed=seen ? data.rows.filter(r=>Date.parse(r.changed)>seen).length : 0;
  const failures=[...bucket.values()].reduce((sum,list)=>sum+(list[0]?.failures??0),0);
  const categories=[
    ['decision',BellRing,decisions],
    ['working',Play,relevant.filter(r=>r.state==='running')],
    ['dependencies',GitBranch,relevant.filter(r=>r.state==='waiting_dependencies')],
    ['schedule',Clock3,relevant.filter(r=>r.state==='scheduled')],
    ['retry',RotateCw,relevant.filter(r=>r.state==='retry_wait')],
    ['input',CircleAlert,relevant.filter(r=>r.blocked||r.held||r.expired)],
  ] as const;
  return <section data-office="" className="grid min-w-0 gap-4 text-sm [overflow-wrap:anywhere]">
    <div className="flex flex-wrap items-center gap-1 border-b pb-3">
      {categories.map(([label,Icon,items])=><button type="button" key={label} disabled={!items.length}
        onClick={e=>open(items[0]!.agent,items[0]!.id,e.currentTarget)}
        className={'flex min-h-9 items-center gap-2 rounded-lg px-2.5 text-xs font-medium enabled:hover:bg-accent disabled:text-muted-foreground '+(label==='decision'&&items.length?'bg-amber-500/10 text-amber-800 dark:text-amber-300':'')}>
        <Icon className="size-4"/>{o(label)} <span className="rounded-md bg-muted px-1.5 py-0.5 tabular-nums text-foreground">{items.length}</span>
      </button>)}
      <Link href={'/workspace/tasks?'+new URLSearchParams({...filters,state:'failed'})} className="inline-flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs hover:bg-accent">
        {t('Tasks.status.failed')} <b>{failures}</b>
      </Link>
    </div>
    {!!decisions.length && <details className="rounded-xl border bg-card px-4 py-3" open={decisions.length<=3}>
      <summary className="cursor-pointer text-sm font-medium">{t('Supervision.inbox')} · {decisions.length}</summary>
      {decisions.map(d=><button type="button" key={d.id} className="mt-3 flex w-full flex-wrap items-center justify-between gap-2 border-t pt-3 text-start text-sm hover:underline" onClick={e=>open(d.agent,d.id,e.currentTarget)}>
        <span className="inline-flex items-center gap-2"><span className="size-2 shrink-0 rounded-full bg-amber-500"/>{d.name??t('Agents.defaultName')} · {d.title}</span>
        {d.expires && <span>{o('expires')} · <LocalTimestamp value={new Date(d.expires).toISOString()}/></span>}
      </button>)}
    </details>}
    <div className="flex flex-wrap items-center gap-3 text-xs">
      <span className="inline-flex items-center gap-2"><span className={'size-2 rounded-full '+(stale?'bg-amber-500':'bg-emerald-500')}/>{o(stale?'stale':'updated')} <LocalTimestamp value={data.at}/></span>
      {stale && <button type="button" className="underline" onClick={()=>router.refresh()}>{o('refresh')}</button>}
      {(!seen||changed>0)&&<button type="button" className="underline" onClick={()=>{try{sessionStorage.setItem(key,String(latest));mark(latest);}catch{}}}>
        {seen ? o('changed',{n:changed})+' · ' : ''}{o('ack')}
      </button>}
      <Button asChild size="sm" variant="ghost" className="ms-auto">
        <Link prefetch={false} href="/workspace/tasks/monitor">{t('Monitor.title')}<ArrowRight/></Link>
      </Button>
      <Button size="sm" variant="outline" onClick={()=>mode(!compact)}>{compact?<Building2/>:<List/>}{compact?o('title'):o('compact')}</Button>
    </div>
    <div className={'grid min-w-0 items-start gap-4 '+(person?'lg:grid-cols-[minmax(0,1fr)_21rem]':'')}>
      <div className="grid min-w-0 gap-4">
        {!staff.length&&<p>{o('empty')}</p>}
        {[...groups].map(([project,team])=><section key={project} className="grid min-w-0 gap-3">
          <h3 className="flex items-center gap-2 font-semibold tracking-tight"><Building2 className="size-4 text-muted-foreground"/>
            {projects.find(p=>p.id===project)?.name??o('team')}
            <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">{team.length}</span>
          </h3>
          <div className={compact?'grid min-w-0 divide-y overflow-hidden rounded-xl border':'grid grid-cols-[repeat(auto-fill,minmax(min(100%,13rem),1fr))] gap-3'}>
            {team.map(a=>{
              const tasks=bucket.get(a.id)??[], current=tasks.filter(moving), work=current[0];
              const waiting=tasks.some(r=>r.pending);
              return <button type="button" key={a.id} aria-pressed={a.id===selected} data-desk={a.id}
                onClick={e=>open(a.id,work?.id??'',e.currentTarget)}
                className={'group flex min-w-0 gap-3 bg-card text-start transition-colors hover:bg-accent/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none '+
                  (compact?'flex-wrap items-center px-4 py-3 aria-pressed:bg-muted':'flex-col justify-between rounded-xl border p-4 shadow-xs hover:border-foreground/30 aria-pressed:border-foreground')}>
                <span className="flex min-w-0 max-w-full items-center gap-2.5">
                  <span className="relative grid size-9 shrink-0 place-items-center rounded-full bg-muted">
                    <AgentAvatar agentId={a.id} appearance={a.appearance} className="size-7"/>
                    <span aria-hidden="true" className={'absolute end-0 bottom-0 size-2.5 rounded-full ring-2 ring-card '+(waiting?'bg-amber-500':work?.state==='running'?'bg-emerald-500':work?'bg-sky-500':'bg-neutral-400')}/>
                  </span>
                  <strong className="min-w-0 truncate font-semibold tracking-tight">{a.name??t('Agents.defaultName')}</strong>
                  {current.length>1&&<span className="rounded-md bg-muted px-1.5 text-xs tabular-nums">{current.length}</span>}
                </span>
                <span className={'min-w-0 text-muted-foreground '+(compact?'flex-1 basis-32 truncate':'line-clamp-2 min-h-10 leading-5')}>
                  {work?.title??tasks[0]?.title??o('idle')}
                </span>
                <span className={'flex min-w-0 items-center justify-between gap-1 text-xs '+(compact?'':'w-full border-t pt-3')}>
                  {waiting?<span className="inline-flex items-center gap-1.5 rounded-md bg-amber-500/10 px-2 py-1 font-medium text-amber-800 dark:text-amber-300"><BellRing className="size-3.5"/>{o('decision')}</span>:
                    work ? work.held || work.blocked ? <span>{o('input')}</span> : <TaskStatus state={work.state}/> : <span className="text-muted-foreground">{o('idle')}</span>}
                  {!compact&&<ArrowRight className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground"/>}
                </span>
                {compact && tasks[0]?.source && <span>{tasks[0].sourceName??t('Agents.defaultName')} → {a.name??t('Agents.defaultName')}</span>}
              </button>;
            })}
          </div>
        </section>)}
      </div>
      {person && <aside tabIndex={-1} ref={inspector} className="sticky top-3 grid min-w-0 gap-3 rounded-2xl border bg-card p-4 shadow-sm max-lg:order-first max-lg:static">
        <div className="flex items-center gap-3">
          <AgentAvatar agentId={person.id} appearance={person.appearance} className="size-10"/>
          <h3 className="text-lg font-semibold">{person.name??t('Agents.defaultName')}</h3>
          <Button size="sm" variant="ghost" className="ms-auto" aria-label={o('close')} onClick={e=>{open('','',opener.current??e.currentTarget);opener.current?.focus();}}><X/></Button>
        </div>
        {person.description && <p className="line-clamp-4 text-muted-foreground">{person.description}</p>}
        <Link className="underline" href={'/workspace/agents/'+person.id}>{t('Workspace.agents')}</Link>
        <div className="grid max-h-56 gap-2 overflow-auto">
          {mine.map(r=><button key={r.id} type="button" aria-pressed={row?.id===r.id} className="flex flex-wrap items-center justify-between gap-1 rounded-xl border p-2 text-start aria-pressed:bg-sidebar" onClick={()=>open(person.id,r.id,opener.current!)}>
            <span>{r.title}</span>{r.flow?<span>{r.pending?o('decision'):o('input')}</span>:<TaskStatus state={r.state}/>}
          </button>)}
        </div>
        {row ? <Inspector next={next} pulse={!!next && transition===next.id} key={row.id} row={row} at={data.at} manage={manage}/> : <p>{o('idle')}</p>}
        <Link href={'/workspace/tasks?'+new URLSearchParams({...filters,agent:person.id})} className="inline-flex items-center gap-1 hover:underline">{t('Tasks.history')}<ArrowRight className="size-4"/></Link>
      </aside>}
    </div>
  </section>;
}
