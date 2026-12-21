'use client';

import { useTranslations } from 'next-intl';
import type { receipt } from '@overdot/core';
import { Story, type Frame } from './story';

const colors={queue:'#5b92ce',active:'#148572',human:'#cc8324',retry:'#8763c9',dependency:'#c35882',scheduled:'#58738d',gap:'#949494'};

export function TimeBar({id,time}:{id:string;time:ReturnType<typeof receipt>}) {
  const t=useTranslations();
  const {elapsed,segments}=time;
  if(!elapsed || !segments.length)return null;
  let left=0;
  const frames:Frame[]=segments.map(({kind,ms,event},i)=>{
    const title=kind==='queue'||kind==='active'||kind==='human'?t(`Playback.${kind}`):t(`Intervals.${kind}`);
    return {key:'p'+i,kind:'fact',refs:[id,String(event??'')],title,
      text:t('Playback.seconds',{n:ms/1000})+' / '+t('Playback.seconds',{n:elapsed/1000}),
      href:'/workspace/tasks/'+id+'#'+(event==null?'history':'e'+event)};
  });
  return <div data-time-bar="" className="grid gap-3">
    <svg viewBox="0 0 600 22" preserveAspectRatio="none" className="h-5 w-full rounded-md" role="group" aria-label={t('Intervals.elapsed')}>
      {segments.map(({kind,ms},i)=>{
        const x=left;
        left+=600*ms/elapsed;
        const f=frames[i]!;
        return <a key={f.key} aria-label={f.title+' · '+f.text} href={f.href}>
          <title>{f.title+' · '+f.text}</title>
          <rect x={x} width={600*ms/elapsed} height="22" fill={colors[kind]} className="hover:opacity-70"/>
        </a>;
      })}
    </svg>
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums">
      {frames.map((f,i)=><a key={f.key} href={f.href} className="inline-flex items-center gap-1 py-1 hover:underline">
        <span className="size-2 rounded-full" style={{backgroundColor:colors[segments[i]!.kind]}}/>{f.title} · {t('Playback.seconds',{n:segments[i]!.ms/1000})}
      </a>)}
    </div>
    <Story label={t('Visual.duration')} story={{schema:1,run:'time-'+id,revision:segments.at(-1)?.event??0,frames}}/>
  </div>;
}
