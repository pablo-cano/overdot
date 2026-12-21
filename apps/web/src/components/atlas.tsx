'use client';

import { useState, useEffect } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowUpRight, Check, Download, Trash2 } from 'lucide-react';
import { compareAtlas, example, parseAtlas, type AtlasInput } from '@overdot/core';
import type { atlasView } from '@overdot/db/workspace';
import { Button } from './ui/button';
import { Textarea } from './ui/fields';
import { AtlasStory } from './visual/atlas-story';
import { useFlow } from './flows';

function csv([a,x,b,y]:AtlasInput) {
  return `market,returned,total\nA,${a},${x}\nB,${b},${y}`;
}

function Comparison({input}:{input:AtlasInput}) {
  const t=useTranslations('Lab');
  const result=compareAtlas(input,useLocale());
  return <div className="grid gap-2">
    <p className="text-sm text-muted-foreground">{t('source')}</p>
    <div className="grid grid-cols-2 gap-3 tabular-nums">
      {['A','B'].map((m,i)=><div key={m} className="rounded-xl border bg-card px-4 py-3">
        <p className="text-sm">{m} · {input[i*2]}/{input[i*2+1]}</p>
        <strong className="text-2xl tracking-tight">{i?result.b:result.a}%</strong>
      </div>)}
    </div>
    <strong>{result.leader==='='?t('tie'):t('lead',{market:result.leader,delta:result.delta})}</strong>
  </div>;
}

export function Atlas({runs}:{runs:Awaited<ReturnType<typeof atlasView>>}) {
  const t=useTranslations();
  const router=useRouter();
  const current=runs[0];
  const template=runs.find(row=>row.reusable);
  const [preview,show]=useState(false);
  const baseline=runs.slice(1).find(row=>row.reusable);
  const locale=useLocale();
  const [text,edit]=useState(csv(current?.input ?? example));
  const [remove,ask]=useState(false);
  const {run,pending,error}=useFlow();
  const input=parseAtlas(text);
  const busy=current?.status==='running';
  const review=current?.status==='waiting';
  useEffect(()=>{
    if (!busy) return;
    const timer=setInterval(()=>{if(!document.hidden) router.refresh();},2000);
    return ()=>clearInterval(timer);
  },[busy,router]);
  return <div data-atlas="" className="mx-auto grid max-w-3xl gap-5 p-4 text-sm [overflow-wrap:anywhere] sm:p-8">
    <header className="grid gap-2">
      <Link href="/workspace" className="w-fit font-medium hover:underline">← Atlas</Link>
      <h1 className="text-3xl font-semibold tracking-tight">{t('Lab.title')}</h1>
      <p className="leading-6 text-muted-foreground">{t('Lab.intro')}</p>
    </header>
    {error}
    {current && <section data-result={current.status} className="grid gap-4 rounded-2xl border p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Atlas #{current.version} · {current.status==='done'?t('Lab.approved'):t('Lab.draft')}</h2>
        <span role="status" className="rounded-full bg-secondary px-3 py-1">{t(`Flow.${current.status}`)}</span>
      </div>
      <div className="flex flex-wrap gap-3">
        {[...current.history,current.task].map((id,i)=><Link className="inline-flex items-center gap-1 font-medium hover:underline" key={id} href={'/workspace/tasks/'+id+'#history'}>
          {i<current.position||!busy&&current.status!=='failed'?<Check className="size-4 text-emerald-600"/>:null}
          {['Nova','Vega','Leo','Atlas'][i]}<ArrowUpRight className="size-3"/>
        </Link>)}
      </div>
      {current.position>=1 && <Comparison input={current.input}/>}
      {baseline && current.position>=1 && <div className="grid gap-1 border-s-2 ps-3">
        <Link className="underline" href={'/workspace/tasks/'+baseline.task+'#history'}>{t('Reuse.relative',{version:baseline.version})}</Link>
        <span>{compareAtlas(baseline.input,locale).leader} → {compareAtlas(current.input,locale).leader}</span>
        {['A','B'].map((m,i)=>{
          const before=baseline.input.slice(2*i,2*i+2).join('/');
          const after=current.input.slice(2*i,2*i+2).join('/');
          return before!==after && <strong key={m}>{m} · {before} → {after}</strong>;
        })}
      </div>}
      {current.position>=1 && <AtlasStory key={JSON.stringify([current,baseline])} current={current} baseline={baseline}/>}
      {current.blocked && <p role="alert">{t('Lab.blocked')}</p>}
      {review && <div className="flex flex-wrap gap-2">
        {[true,false].map(approve=><Button key={String(approve)} data-approve={String(approve)} className="h-auto min-h-10 max-w-full whitespace-normal"
          disabled={pending || (approve && current.blocked)} variant={approve?'default':'outline'}
          onClick={()=>run({action:'decision',id:current.id,task:current.task,revision:current.revision,approve})}>{t(approve?'Lab.approve':'Lab.another')}</Button>)}
      </div>}
      {current.status==='stopped' && <p>{t('Lab.revise')}</p>}
      <div className="flex flex-wrap items-center gap-4">
        {current.file && current.status==='done' && <Button asChild><a href={'/api/files/'+current.file}><Download/>Atlas-{current.version}.pdf</a></Button>}
        <Link className="underline" href={'/workspace/map?task='+current.task}>{t('Workspace.map')}</Link>
      </div>
    </section>}
    {!busy && !review && template && !preview && <Button data-reuse="" className="h-auto min-h-10 whitespace-normal" onClick={()=>show(true)}>{t('Reuse.again')}</Button>}
    {!busy && !review && (!template||preview) && <section className="grid gap-4 rounded-2xl border p-5">
      {template && <div className="grid gap-2 rounded-xl bg-sidebar p-4">
        <strong>{t('Reuse.preview')} · #1</strong>
        <p>Nova → Vega → Leo → {t('Lab.approve')} → Vega</p>
        <p>{t('Reuse.rules')}</p>
      </div>}
      <label htmlFor="source"  className="font-semibold">{t('Lab.sourceLabel')}</label>
      <Textarea id="source" spellCheck={false} maxLength={128} value={text} onChange={e=>edit(e.target.value)}
        className="min-h-24 font-mono" aria-invalid={!input}/>
      {input?<Comparison input={input}/>:<p role="alert">{t('Lab.invalid')}</p>}
      <div className="flex flex-wrap gap-2">
        <Button data-start="" disabled={!input||pending||(current?.status==='stopped' && input?.every((n,i)=>n===current.input[i]))}
          onClick={()=>input && run({action:'atlas',id:crypto.randomUUID(),previous:current?.id ?? null,input,confirmed:true,recipe:template?.id})}>
          {t(template?'Reuse.confirm':current?'Flow.run':'Lab.start')}
        </Button>
        <Button variant="outline" data-change="" disabled={!input || !input.every((n,i)=>n===example[i])} onClick={()=>edit(csv([21,24,22,24]))}>{t('Lab.change')}</Button>
        <Button data-reset="" variant="ghost" disabled={text===csv(example)} onClick={()=>edit(csv(example))}>{t('Visual.reset')}</Button>
      </div>
    </section>}
    {runs.slice(1).map(row=><div key={row.id} className="flex flex-wrap items-center gap-3 border-t py-3">
      <Link href={'/workspace/tasks/'+row.task+'#history'} className="font-medium underline">Atlas #{row.version} · {t(`Flow.${row.status}`)}</Link>
      {row.file && <a className="underline" href={'/api/files/'+row.file}>PDF</a>}
      {csv(row.input)!==csv(current!.input) && <Link className="underline" href={'/workspace/tasks/'+current!.task+'#history'}>{t('Lab.earlier')} → #{current!.version}</Link>}
    </div>)}
    {current && !busy && <Button className="h-auto min-h-10 max-w-full justify-self-start whitespace-normal" disabled={pending}
      variant={remove?'outline':'ghost'} data-remove="" onClick={()=>remove?run({action:'removeAtlas',id:current.id}):ask(true)}>
      <Trash2/>{t(remove?'Lab.confirm':'Lab.remove')}</Button>}
  </div>;
}
