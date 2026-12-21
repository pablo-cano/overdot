'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight, Link2, Pause, Play, RotateCcw, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '../ui/button';

export type Frame = {
  key:string; kind:'fact'|'example'|'decision'; title:string; text:string;
  href?:string; refs:string[]; label?:string; visual?:ReactNode;
  metrics?:{count:number;total:number;percent:string}[];marker?:boolean;
};

export type Presentation = {schema:1; run:string; revision:number; frames:Frame[]};

export function Story({story,label,extra}:{story:Presentation;label:string;extra?:ReactNode}) {
  const t=useTranslations();
  const [index,show]=useState(-1);
  const [playing,play]=useState(false);
  const [copied,mark]=useState(false);
  const trigger=useRef<HTMLButtonElement>(null);
  const panel=useRef<HTMLDivElement>(null);
  const bar=useRef<HTMLDivElement>(null);
  const {frames,run,revision}=story;
  const frame=frames[index];
  const anchor=(key:string)=>'#story-'+run+'-'+revision+'-'+key;
  const last=index===frames.length-1;
  function go(i:number){
    play(false);
    show(i);
    if(i===-1)trigger.current?.focus();
    else if(index<0) requestAnimationFrame(()=>panel.current?.focus());
  }
  useEffect(()=>{
    function link(){
      const i=frames.findIndex(f=>anchor(f.key)===location.hash);
      if(i>=0)go(i);
    }
    const hide=()=>{if(document.hidden)play(false);};
    link();
    addEventListener('hashchange',link);
    document.addEventListener('visibilitychange',hide);
    return ()=>{removeEventListener('hashchange',link);document.removeEventListener('visibilitychange',hide);};
  },[run,revision]);
  useEffect(()=>{
    mark(false);
    if(!playing || last || index<0){play(false);return;}
    const timer=setTimeout(()=>show(i=>i+1),4000);
    return ()=>clearTimeout(timer);
  },[playing,index,last]);
  useEffect(()=>{
    if(!frame || matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    let done=false;
    let animation:Animation|undefined;
    import('./lantern').then(({lerp,smooth})=>{
      if(done || !bar.current)return;
      const keys=Array.from({length:21},(_,i)=>{
        const [progress]=lerp([0,0],[1,0],smooth(i/20));
        return {transform:'scaleX('+progress+')'};
      });
      animation=bar.current.animate(keys,{duration:450});
    }).catch(()=>{});
    return ()=>{done=true;animation?.cancel();};
  },[index]);
  if(!frames.length)return null;
  const open=()=>go(frame?-1:0);
  return <div data-story={run} className="min-w-0 space-y-3 text-sm [overflow-wrap:anywhere]">
    <div className="flex flex-wrap gap-2">
      <Button ref={trigger} data-explain="" type="button" variant="outline" aria-expanded={!!frame} onClick={open} className="h-auto min-h-9 max-w-full whitespace-normal">{frame?<X/>:<Play/>}{label}</Button>
      {extra}
    </div>
    {frame&&<div data-frame={frame.key} ref={panel} tabIndex={-1} role="region" aria-label={label}
      className="grid gap-3 rounded-xl border bg-background p-3 text-foreground outline-offset-2 sm:p-4"
      onKeyDown={e=>{
        if(e.altKey||e.ctrlKey||e.metaKey)return;
        if(e.key==='Escape')go(-1);
        else if(e.key==='ArrowRight')go(Math.min(frames.length-1,index+1));
        else if(e.key==='ArrowLeft')go(Math.max(0,index-1));
        else if(e.key==='Home')go(0);
        else if(e.key==='End')go(frames.length-1);
        else return;
        e.preventDefault();e.stopPropagation();
      }}>
      <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
        <span>{frame.label??t(`Visual.${frame.kind}`)}</span>
        <span className="tabular-nums">{index+1} / {frames.length}</span>
      </div>
      <div className="grid gap-2" aria-live="polite" aria-atomic="true">
        <strong className="text-lg tracking-tight">{frame.title}</strong>
        {frame.visual}
        <p className="whitespace-pre-wrap leading-6">{frame.text}</p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {frame.href&&<a data-proof="" className="inline-flex items-center gap-1 font-medium underline underline-offset-4" href={frame.href}>{t('Playback.evidence')}<ArrowUpRight size={14}/></a>}
        <button type="button" className="flex items-center gap-1 text-xs text-muted-foreground hover:underline" onClick={()=>navigator.clipboard?.writeText(location.href.split('#')[0]+anchor(frame.key)).then(()=>mark(true)).catch(()=>{})}><Link2 size={14}/>{t(copied?'Visual.copied':'Visual.copy')}</button>
      </div>
      <div className="flex gap-1" aria-label={t('Visual.steps')}>
        {frames.map((f,i)=><button type="button" title={f.title} aria-label={(i+1)+' · '+f.title} aria-current={i===index?'step':undefined} key={f.key} className="h-5 min-w-0 flex-1" onClick={()=>go(i)}>
          <div className="h-1 rounded-full bg-muted"><div ref={i===index?bar:undefined} className={'h-full origin-left rounded-full '+(i<=index?'bg-foreground':'')}/></div>
        </button>)}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" aria-label={t('Playback.previous')} variant="outline" disabled={!index} onClick={()=>go(index-1)} size="icon"><ArrowLeft/></Button>
        <Button data-play="" type="button" onClick={()=>{if(last)show(0);play(!playing);}} className="h-auto min-h-9 max-w-full whitespace-normal">
          {last?<RotateCcw/>:playing?<Pause/>:<Play/>}{t(last?'Visual.again':playing?'Playback.pause':'Playback.play')}
        </Button>
        <Button type="button" aria-label={t('Playback.next')} variant="outline" size="icon" disabled={last} onClick={()=>go(index+1)}><ArrowRight/></Button>
        <Button type="button" aria-label={t('Visual.close')} size="icon" variant="ghost" onClick={()=>go(-1)}><X/></Button>
      </div>
    </div>}
  </div>;
}
