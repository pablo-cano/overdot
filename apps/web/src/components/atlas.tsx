'use client';
import {AtlasSteps} from './atlas-steps';

import { useState, useEffect } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowUpRight, Check, Download, Trash2 } from 'lucide-react';
import { repeatedObservation, compareAtlas, example, parseAtlas, parseSheet, atlasDefinition, type AtlasDefinition, type AtlasInput } from '@overdot/core';
import type { atlasView } from '@overdot/db/workspace';
import { Button } from './ui/button';
import { Input, Textarea } from './ui/fields';
import { AtlasStory } from './visual/atlas-story';
import { useFlow } from './flows';

function csv([a,x,b,y]:AtlasInput) {
  return `market,returned,total\nA,${a},${x}\nB,${b},${y}`;
}

function Comparison({input,d}:{input:AtlasInput;d?:AtlasDefinition|null}) {
  const own=useTranslations('Own');
  const t=useTranslations('Lab');
  const result=compareAtlas(input,useLocale());
  return <div className="grid gap-2">
    <p className="text-sm text-muted-foreground">{d?<>{own('manual')} · {d.metric} · {d.period}<br/>{d.part} / {d.total}</>:t('source')}</p>
    <div className="grid gap-3 tabular-nums min-[400px]:grid-cols-2">
      {['A','B'].map((m,i)=><div key={m} className="rounded-xl border bg-card px-4 py-3">
        <p className="text-sm">{d?(i?d.second:d.first):m} · {input[i*2]}/{input[i*2+1]}</p>
        <strong className="text-xl tracking-tight sm:text-2xl">{i?result.b:result.a}%</strong>
      </div>)}
    </div>
    <strong>{result.leader==='='?t('tie'):d?own('higher',{market:result.leader==='A'?d.first:d.second,delta:result.delta}):t('lead',{market:result.leader,delta:result.delta})}</strong>
  </div>;
}

type Runs=Awaited<ReturnType<typeof atlasView>>;
export function Atlas({runs,guided}:{runs:Runs;guided?:boolean}) {
  const t=useTranslations('Own');
  const [selected,select]=useState(!guided&&runs[0]?.definition?runs[0].project:'sample');
  const groups=runs.filter((r,i)=>r.definition&&runs.findIndex(v=>v.project===r.project)===i);
  const own=selected!=='sample';
  const subset=runs.filter(r=>own?r.project===selected:!r.definition);
  return <div className="min-w-0">
    <nav className="mx-auto flex max-w-3xl flex-wrap gap-2 px-4 pt-5 sm:px-8">
      {[['sample',t('sample')],...groups.map(g=>[g.project,g.definition!.metric+' · '+g.definition!.period+' #'+g.version]),['new',t('start')]].map(([key,title])=>
        <Button data-series={key} type="button" className="h-auto min-h-9 max-w-full whitespace-normal [overflow-wrap:anywhere]" key={key} variant={selected===key?'default':'outline'} aria-pressed={selected===key} onClick={()=>select(key!)}>{title}</Button>)}
    </nav>
    <ComparisonSeries guided={guided} key={selected} runs={subset} own={own}/>
  </div>;
}

function ReportProgress({current}:{current?:Runs[number]}) {
  const t=useTranslations('AtlasProgress');
  const step=current?.status==='done'||current?.position===3?2:current?1:0;
  const message=!current?'start':current.status==='done'?'ready':current.status==='waiting'?'waiting':step===2?'building':'checking';
  return <section aria-label={t('title')} data-progress="" className="grid gap-3 rounded-2xl border bg-card p-4">
    <AtlasSteps labels={[t('data'),t('review'),t('report')]} current={step} completed={current?.status==='done'}/>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p role="status" aria-atomic="true" className="text-muted-foreground">{t(message)}</p>
      {current?.status==='waiting'&&<a href="#atlas-decision" className="font-medium underline underline-offset-4">{t('jump')}</a>}
    </div>
  </section>;
}

function ComparisonSeries({runs,own,guided}:{runs:Runs;own:boolean;guided?:boolean}) {
  const t=useTranslations();
  const router=useRouter();
  const current=runs[0];
  const template=runs.find(row=>row.reusable);
  const [preview,show]=useState(false);
  const baseline=runs.slice(1).find(row=>row.reusable);
  const locale=useLocale();
  const [fields,setFields]=useState<AtlasDefinition>(current?.definition??{metric:'',first:'',second:'',part:'',total:'',period:''});
  const definition=own?atlasDefinition.safeParse(fields).data:undefined;
  const [text,edit]=useState(own?'':csv(current?.input ?? example));
  const [remove,ask]=useState(false);
  const {run,pending,error}=useFlow();
  const input=own?(definition&&parseSheet(text)):parseAtlas(text);
  const busy=current?.status==='running';
  const review=current?.status==='waiting';
  useEffect(()=>{
    if (!busy) return;
    const timer=setInterval(()=>{if(!document.hidden) router.refresh();},2000);
    return ()=>clearInterval(timer);
  },[busy,router]);
  return <div data-atlas="" className="mx-auto grid max-w-3xl gap-5 p-4 text-sm [overflow-wrap:anywhere] sm:p-8">
    <header className="grid gap-2">
      <Link href="/workspace" className="w-fit font-medium hover:underline">← {t('Workspace.home')}</Link>
      <h1 className="text-3xl font-semibold tracking-tight">{own?current?.definition?.metric??t('Own.start'):t('Lab.title')}</h1>
      <p className="leading-6 text-muted-foreground">{own?t('Own.manual'):t('Lab.intro')}</p>
    </header>
    {guided&&!own&&<section data-weekly="" className="grid gap-3 rounded-2xl bg-teal-50 p-4 text-teal-950 dark:bg-teal-950 dark:text-teal-50">
      <strong>{t('StartHere.preview')}</strong>
      {!current||preview?<><p>{t('StartHere.correction')}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" className="text-foreground" aria-pressed={text===csv(example)} onClick={()=>edit(csv(example))}>B · 15/24</Button>
          <Button type="button" variant="outline" className="text-foreground" aria-pressed={text===csv([21,24,22,24])} onClick={()=>edit(csv([21,24,22,24]))}>B · 22/24</Button>
          {input&&<output aria-live="polite">{compareAtlas(input,locale).leader==='='?t('Lab.tie'):t('Lab.lead',{market:compareAtlas(input,locale).leader,delta:compareAtlas(input,locale).delta})}</output>}
        </div></>:<div className="grid gap-2">
          <span>{t('Lab.source')} · A {current.input.slice(0,2).join('/')} · B {current.input.slice(2).join('/')}</span>
          {current.status==='done'&&current.file&&<a className="font-semibold underline" href={'/api/files/'+current.file}>{t('AtlasProgress.ready')} · PDF</a>}
        </div>}
    </section>}
    {error}
    {!current?.blocked && current?.status!=='failed' && current?.status!=='stopped' &&
      <ReportProgress current={preview?undefined:current}/>}
    {current && <section data-result={current.status} className="grid gap-4 rounded-2xl border p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Atlas #{current.version} · {current.status==='done'?t('Lab.approved'):t('Lab.draft')}</h2>
        <span role="status" className="rounded-full bg-secondary px-3 py-1">{t(`Flow.${current.status}`)}</span>
      </div>
      <div className="flex flex-wrap gap-3">
        {[...current.history,current.task].map((id,i)=><Link className="inline-flex items-center gap-1 font-medium hover:underline" key={id} href={'/workspace/tasks/'+id+'#history'}>
          {i<current.position||!busy&&current.status!=='failed'?<Check className="size-4 text-emerald-600"/>:null}
          {['Nova','Vega','Leo','Vega'][i]}<ArrowUpRight className="size-3"/>
        </Link>)}
      </div>
      {current.position>=1 && <Comparison input={current.input} d={current.definition}/>}
      {baseline && current.position>=1 && <div className="grid gap-1 border-s-2 ps-3">
        <Link className="underline" href={'/workspace/tasks/'+baseline.task+'#history'}>{t('Reuse.relative',{version:baseline.version})}</Link>
        <span>{compareAtlas(baseline.input,locale).leader} → {compareAtlas(current.input,locale).leader}</span>
        {['A','B'].map((m,i)=>{
          const before=baseline.input.slice(2*i,2*i+2).join('/');
          const after=current.input.slice(2*i,2*i+2).join('/');
          const d=current.definition;
          const a=baseline.input[2*i]!,b=current.input[2*i]!,x=baseline.input[2*i+1]!,y=current.input[2*i+1]!;
          const diff=compareAtlas([a,x,b,y],locale);
          return before!==after && <strong key={m}>{d?(i?d.second:d.first):m} · {before} → {after}
            {d&&<span className="block font-normal">{d.part} {b>a?'+':''}{b-a} · {d.total} {x} → {y} · {diff.leader==='B'?'+':diff.leader==='A'?'−':''}{diff.delta} {t('Own.points')}</span>}
          </strong>;
        })}
      </div>}
      {current.position>=1 && <AtlasStory key={JSON.stringify([current,baseline])} current={current} baseline={baseline}/>}
      {current.blocked && <p role="alert">{t('Lab.blocked')}</p>}
      {review && <div id="atlas-decision" tabIndex={-1} className="flex scroll-mt-24 flex-wrap gap-2 rounded-lg focus-visible:ring-2 focus-visible:ring-ring">
        {[true,false].map(approve=><Button key={String(approve)} data-approve={String(approve)} className="h-auto min-h-10 max-w-full whitespace-normal"
          disabled={pending || (approve && current.blocked)} variant={approve?'default':'outline'}
          onClick={()=>run({action:'decision',id:current.id,task:current.task,revision:current.revision,approve})}>{t(approve?'Lab.approve':'Lab.another')}</Button>)}
      </div>}
      {current.status==='stopped' && <p>{t(own?'Again.period':'Lab.revise')}</p>}
      <div className="flex flex-wrap items-center gap-4">
        {current.file && current.status==='done' && <Button asChild><a href={'/api/files/'+current.file}><Download/>Atlas-{current.version}.pdf</a></Button>}
        <Link className="underline" href={'/workspace/map?task='+current.task}>{t('Workspace.map')}</Link>
      </div>
    </section>}
    {!busy && !review && template && !preview && <Button data-reuse="" className="h-auto min-h-10 whitespace-normal" onClick={()=>show(true)}>{t('Reuse.again')}</Button>}
    {!busy && !review && (!template||preview) && <section className="grid gap-4 rounded-2xl border p-5">
      {template && !own && <div className="grid gap-2 rounded-xl bg-sidebar p-4">
        <strong>{t('Reuse.preview')} · #1</strong>
        <p>Nova → Vega → Leo → {t('Lab.approve')} → Vega</p>
        <p>{t('Reuse.rules')}</p>
      </div>}
      {own&&<div className="grid gap-3 sm:grid-cols-2">
        {(['metric','period','first','second','part','total'] as const).map(key=><label key={key} className="grid min-w-0 gap-1 font-medium">{t(`Own.${key}`)}
          <Input name={key} value={fields[key]} maxLength={64} readOnly={!!current&&key!=='period'} onChange={e=>setFields({...fields,[key]:e.target.value})}/></label>)}
      </div>}
      <label htmlFor="source" className="font-semibold">{t(own?'Own.paste':'Lab.sourceLabel')}</label>
      <Textarea id="source" spellCheck={false} maxLength={128} value={text} onChange={e=>edit(e.target.value)}
        className="min-h-24 font-mono" aria-invalid={!!text&&!input} aria-describedby={text&&!input?'atlas-error':undefined}/>
      {input?<Comparison input={input} d={definition}/>:text&&<p id="atlas-error" role="alert">{t(own?'Own.invalid':'Lab.invalid')}</p>}
      <div className="flex flex-wrap gap-2">
        <Button data-start="" className="h-auto min-h-10 max-w-full whitespace-normal" disabled={!input||pending||(current && repeatedObservation(current,input,definition))}
          onClick={()=>input && run({action:'atlas',id:crypto.randomUUID(),previous:current?.id ?? null,input,definition,confirmed:true,recipe:template?.id})}>
          {t(own?'Own.confirm':template?'Reuse.confirm':current?'Flow.run':'Lab.start')}
        </Button>
        {!own&&<><Button variant="outline" className="h-auto min-h-10 max-w-full whitespace-normal" data-change="" disabled={!input || !input.every((n,i)=>n===example[i])} onClick={()=>edit(csv([21,24,22,24]))}>{t('Lab.change')}</Button>
        <Button data-reset="" variant="ghost" disabled={text===csv(example)} onClick={()=>edit(csv(example))}>{t('Visual.reset')}</Button></>}
      </div>
    </section>}
    {runs.slice(1).map(row=><div key={row.id} className="flex flex-wrap items-center gap-3 border-t py-3">
      <Link href={'/workspace/tasks/'+row.task+'#history'} className="font-medium underline">{row.definition&&row.definition.period+' · '}Atlas #{row.version} · {t(`Flow.${row.status}`)}</Link>
      {row.file && <a className="underline" href={'/api/files/'+row.file}>PDF</a>}
      {csv(row.input)!==csv(current!.input) && <Link className="underline" href={'/workspace/tasks/'+current!.task+'#history'}>{t('Lab.earlier')} → #{current!.version}</Link>}
    </div>)}
    {current && !busy && <Button className="h-auto min-h-10 max-w-full justify-self-start whitespace-normal" disabled={pending}
      variant={remove?'outline':'ghost'} data-remove="" onClick={()=>remove?run({action:'removeAtlas',id:current.id}):ask(true)}>
      <Trash2/>{t(remove?'Lab.confirm':own?'Own.remove':'Lab.remove')}</Button>}
  </div>;
}
