'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { AgentAppearance } from '@overdot/core/appearance';
import { isTaskActive } from '@overdot/core';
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

function Desk({id,appearance,active,waiting}:{id:string;appearance?:AgentAppearance|null;active:boolean;waiting:boolean}) {
  const color=waiting?'#ffbf68':active?'#51c7a6':'#9ba9c1';
  return <span aria-hidden="true" className="relative block w-40 max-w-full">
    <svg viewBox="0 0 180 128" className="block w-full" fill="none" strokeLinejoin="round">
      <path d="M3 83 90 40 177 83 90 126Z" fill="currentColor" opacity=".055"/>
      <path d="M28 86 83 58 151 92 94 119Z" fill="#162137" opacity=".13"/>
      <path d="M41 54 68 41 93 53 65 67Z" fill="#8a94b4"/>
      <path d="M38 52V24Q38 15 46 12L61 5Q69 2 69 11V40L44 55Z" fill="#8592b2"/>
      <path d="M39 23 62 12V39L39 49Z" fill="#677292"/>
      <path d="M37 68V91L47 96V73M96 93V119L105 114V88M144 67V91L153 86V62" fill="#77829c" />
      <path d="M31 63 94 32 158 64V72L96 103 31 71Z" fill="#a5adc2"/>
      <path d="M31 63 94 32 158 64 96 95Z" fill="#fff5df" stroke="#dacfb8"/>
      <path d="M31 63 96 95V103L31 71Z" fill="#d5bc96"/>
      <path d="M64 64 89 52 105 60 81 72Z" fill="#94a1ba"/>
      <path d="M73 64 91 55M78 66 96 57M83 68 101 59" stroke="#f4f8ff" strokeWidth="2"/>
      <path d="M103 65 111 61 125 68 116 73Z" fill="#667389"/>
      <path d="M112 54 112 66" stroke="#57647e" strokeWidth="5"/>
      <path d="M92 22 96 20 137 40V69L133 71 92 51Z" fill="#263449"/>
      <path d="M93 22 133 42V71L93 51Z" fill="#42516b"/>
      <path d="M97 29 128 44V62L97 47Z" fill="#263449"/>
      <path d="M102 36 123 46M102 41 116 48" stroke={color} strokeWidth="3" strokeLinecap="round"/>
      <path d="M67 77 84 85" stroke={color} strokeWidth="4" strokeLinecap="round"/>
      <path d="M135 82 149 88 146 103 138 100Z" fill="#bc7956"/>
      <path d="M142 90Q122 78 132 72Q141 73 142 90M142 88Q140 67 152 67Q159 76 142 88M143 91Q152 77 159 84Q157 91 143 91" fill="#41ac89"/>
    </svg>
    <AgentAvatar agentId={id} appearance={appearance} className="absolute start-[24%] top-[8%] size-[35%]"/>
  </span>;
}

function Inspector({row, at, manage}:{row:Row;at:string;manage:boolean}) {
  const t=useTranslations();
  const task=useTask(row.id,true);
  const elapsed=Math.max(0,Math.floor((Date.parse(task?.finishedAt ?? at)-Date.parse(row.at))/1000));
  const attempts = task?.codingMode==='gateway' ? task.codingRequests : task?.attempts;
  const tokens=attempts?.flatMap(a=>[a.usage?.inputTokens,a.usage?.outputTokens]).filter((n):n is number=>n!=null);
  const report=attempts?.reduce((n,a)=>n+('modelRequests' in a ? a.modelRequests : 1),0);
  return <div className="mt-3 grid gap-3 border-t pt-3">
    {row.kind && <p>{t('Office.last')} · {t(`Tasks.event.${taskEventKeys[row.kind]}`)}</p>}
    {row.expires && <p>{t('Office.expires')} · <LocalTimestamp value={new Date(row.expires).toISOString()}/></p>}
    {row.source && <Link prefetch={false} href={'/workspace/tasks/'+row.source} className="rounded-xl bg-sidebar p-3 hover:underline">
      {row.sourceName ?? t('Agents.defaultName')} → {row.name ?? t('Agents.defaultName')}
      {row.step && ' · '+t('Flow.step',{number:row.step})}
      {row.reviewer && ' · '+t('Handoff.reviewer')}
      <span className="block">{t('Playback.evidence')}</span>
    </Link>}
    {task === null ? <p>{t('Playback.missing')}</p> : task && <>
      <p>{t('Office.elapsed')} · {t('Playback.seconds',{n:elapsed})}</p>
      <p>{t('Collaboration.toolUsage',{used:task.toolUses,limit:task.toolLimit})}</p>
      <p>{t('Playback.requests')} · {report} / {t('Playback.tokens')} · {tokens?.length ? tokens.reduce((n,x)=>n+x,0) : '—'}</p>
      {task.attempts.map(a=><Recall key={a.number} items={a.recall}/>)}
    </>}
    <div className="flex flex-wrap gap-2">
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
  const person=staff.find(a=>a.id===selected);
  const mine=bucket.get(selected)??[];
  const row=mine.find(r=>r.id===picked)??mine[0];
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
    <div className="flex flex-wrap gap-2">
      {categories.map(([label,Icon,items])=><button type="button" key={label} disabled={!items.length}
        onClick={e=>open(items[0]!.agent,items[0]!.id,e.currentTarget)}
        className={'flex min-h-10 items-center gap-2 rounded-xl border px-3 font-medium enabled:hover:underline disabled:text-muted-foreground '+(label==='decision'&&items.length?'bg-amber-100 text-amber-950':'bg-card')}>
        <Icon className="size-4"/>{o(label)} <b>{items.length}</b>
      </button>)}
      <Link href={'/workspace/tasks?'+new URLSearchParams({...filters,state:'failed'})} className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 hover:underline">
        {t('Tasks.status.failed')} <b>{failures}</b>
      </Link>
    </div>
    {!!decisions.length && <details className="rounded-xl border p-3" open={decisions.length<=3}>
      <summary className="cursor-pointer font-semibold">{t('Supervision.inbox')} · {decisions.length}</summary>
      {decisions.map(d=><button type="button" key={d.id} className="mt-2 flex w-full flex-wrap justify-between gap-2 rounded-lg bg-sidebar p-3 text-start hover:underline" onClick={e=>open(d.agent,d.id,e.currentTarget)}>
        <span>{d.name??t('Agents.defaultName')} · {d.title}</span>
        {d.expires && <span>{o('expires')} · <LocalTimestamp value={new Date(d.expires).toISOString()}/></span>}
      </button>)}
    </details>}
    <div className="flex flex-wrap items-center gap-3 text-xs">
      <span className="inline-flex items-center gap-2"><span className={'size-2 rounded-full '+(stale?'bg-amber-500':'bg-emerald-500')}/>{o(stale?'stale':'updated')} <LocalTimestamp value={data.at}/></span>
      {stale && <button type="button" className="underline" onClick={()=>router.refresh()}>{o('refresh')}</button>}
      {(!seen||changed>0)&&<button type="button" className="underline" onClick={()=>{try{sessionStorage.setItem(key,String(latest));mark(latest);}catch{}}}>
        {seen ? o('changed',{n:changed})+' · ' : ''}{o('ack')}
      </button>}
      <Button size="sm" variant="outline" className="ms-auto" onClick={()=>mode(!compact)}>{compact?<Building2/>:<List/>}{compact?o('title'):o('compact')}</Button>
    </div>
    <div className={'grid min-w-0 items-start gap-4 '+(person?'lg:grid-cols-[minmax(0,1fr)_21rem]':'')}>
      <div className="grid min-w-0 gap-4">
        {!staff.length&&<p>{o('empty')}</p>}
        {[...groups].map(([project,team])=><section key={project} className="rounded-3xl border bg-sidebar p-3 sm:p-5">
          <h3 className="mb-3 flex items-center gap-2 font-semibold"><Building2 className="size-4"/>{projects.find(p=>p.id===project)?.name??o('team')} · {team.length}</h3>
          <div className={compact?'grid gap-1':'grid grid-cols-[repeat(auto-fill,minmax(min(100%,9rem),1fr))] gap-2 rounded-2xl p-1'}
            style={compact?undefined:{backgroundImage:'repeating-linear-gradient(26.565deg,transparent 0 31px,#858aa21c 31px 32px),repeating-linear-gradient(-26.565deg,transparent 0 31px,#858aa21c 31px 32px)'}}>
            {team.map(a=>{
              const tasks=bucket.get(a.id)??[], current=tasks.filter(moving), work=current[0];
              const waiting=tasks.some(r=>r.pending);
              return <button type="button" key={a.id} aria-pressed={a.id===selected} data-desk={a.id}
                onClick={e=>open(a.id,work?.id??'',e.currentTarget)}
                className={'group relative flex min-w-0 items-center gap-1 rounded-2xl border border-transparent p-2 hover:bg-card focus-visible:outline-2 aria-pressed:border-foreground aria-pressed:bg-card '+(compact?'flex-wrap gap-3 bg-card text-start':'flex-col justify-end')}>
                {compact ? <AgentAvatar agentId={a.id} appearance={a.appearance} className="size-8"/> :
                  <Desk id={a.id} appearance={a.appearance} active={!!tasks[0]?.active} waiting={waiting}/>}
                <strong className="max-w-full truncate">{a.name??t('Agents.defaultName')}</strong>
                {current.length>1&&<b className="rounded-full bg-primary px-2 text-xs text-primary-foreground">{current.length}</b>}
                {waiting ? <span className="rounded-full bg-amber-100 px-2 py-1 text-xs text-amber-950">{o('decision')}</span> :
                  work ? work.held || work.blocked ? <span>{o('input')}</span> : <TaskStatus state={work.state}/> : <span className="text-xs text-muted-foreground">{o('idle')}</span>}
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
        {row ? <Inspector key={row.id+row.changed} row={row} at={data.at} manage={manage}/> : <p>{o('idle')}</p>}
        <Link href={'/workspace/tasks?'+new URLSearchParams({...filters,agent:person.id})} className="inline-flex items-center gap-1 hover:underline">{t('Tasks.history')}<ArrowRight className="size-4"/></Link>
      </aside>}
    </div>
  </section>;
}
