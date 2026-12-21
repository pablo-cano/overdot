import dynamic from 'next/dynamic';
import { useState } from 'react';
import { Button } from '../ui/button';
import { compareAtlas, example, type AtlasInput } from '@overdot/core';
import type { atlasView } from '@overdot/db/workspace';
import { useLocale, useTranslations } from 'next-intl';
import { AgentAvatar } from '../agent-avatar';
import { Lesson } from './lesson';
import { FilmButton } from './film-button';
import { Story, type Frame } from './story';

const Depth=dynamic(()=>import('./depth'),{ssr:false});

type Run=Awaited<ReturnType<typeof atlasView>>[number];

function Ratios({input,unit}:{input:AtlasInput;unit:boolean}) {
  const locale=useLocale();
  const result=compareAtlas(input,locale);
  return <div className="grid gap-4 rounded-xl bg-muted/50 p-4 tabular-nums">
    {(['A','B'] as const).map((name,i)=>{
      const count=input[i*2]!,total=input[i*2+1]!;
      const color=i?'#8060da':'#0c8976';
      return <div key={name}>
        <div className="mb-1 flex justify-between font-semibold"><span>{name} · {count}/{total}</span><span>{i?result.b:result.a}%</span></div>
        {input[1]===24&&input[3]===24?<svg viewBox="0 0 288 48" className="max-w-80" aria-hidden="true">
          {Array.from({length:24},(_,j)=><circle key={j} cx={12+24*(j%12)} cy={j<12?12:36} r="9" fill={unit&&i===1&&j===21?'#ea7919':j<count?color:'currentColor'} opacity={j<count?1:.13}/>)}
          {unit&&i===1&&<circle cx="228" cy="36" r="11" stroke="currentColor" fill="none"/>}
        </svg>:<svg viewBox="0 0 300 10" className="w-full" aria-hidden="true">
          <rect width="300" height="10" rx="4" fill="currentColor" opacity=".1"/><rect width={300*count/total} height="10" rx="4" fill={color}/>
        </svg>}
      </div>;
    })}
  </div>;
}

export function AtlasStory({current,baseline}:{current:Run;baseline?:Run}) {
  const t=useTranslations();
  const locale=useLocale();
  const [depth,toggle]=useState(false);
  const frames:Frame[]=[];
  const sample=!current.definition&&baseline?.input.every((n,i)=>n===example[i])&&current.input.every((n,i)=>n===[21,24,22,24][i]);
  const href=(task:string)=>'/workspace/tasks/'+task+'#history';
  function add(row:Run,key:string,input:AtlasInput,illustration=false){
    const result=compareAtlas(input,locale);
    const d=row.definition;
    const lead=result.leader==='='?t('Lab.tie'):d?t('Own.higher',{market:result.leader==='A'?d.first:d.second,delta:result.delta}):t('Lab.lead',{market:result.leader,delta:result.delta});
    const unit=!!sample&&key==='result';
    const task=row.history[1]??row.task;
    const fractions=(d?d.metric+' · '+d.period+' · '+d.part+' / '+d.total+'\nA · '+d.first+'   B · '+d.second+'\n':'')+'A · '+input[0]+'/'+input[1]+'    B · '+input[2]+'/'+input[3];
    frames.push({key,kind:illustration?'example':'fact',title:illustration?t('Lab.tie'):unit?t('Visual.unit'):lead,
      label:illustration?t('Visual.example'):(row.status==='done'?'':t('Lab.draft')+' · ')+'Atlas #'+row.version+' · '+t(key==='before'?'Visual.past':'Visual.fact'),
      text:illustration?t('Visual.tie'):fractions+(unit?'\n'+lead:''),refs:[row.id,String(row.revision),task],
      href:href(task),marker:unit,metrics:[{count:input[0],total:input[1],percent:result.a},{count:input[2],total:input[3],percent:result.b}],
      visual:<Ratios input={input} unit={unit}/>});
  }
  if(baseline)add(baseline,'before',baseline.input);
  if(sample)add(current,'tie',[21,24,21,24],true);
  add(current,'result',current.input);
  const review=current.history[2]??current.task;
  frames.push({key:'review',label:current.status==='waiting'?t('Visual.decision'):t('Visual.fact'),kind:current.status==='waiting'?'decision':'fact',title:t(`Flow.${current.status}`),
    text:[current.verified?t('Visual.check'):t('Playback.missing'),current.blocked?t('Lab.blocked'):current.status==='waiting'?t('Playback.consequence'):current.status==='stopped'?t('Lab.revise'):''].filter(Boolean).join('\n'),
    refs:[current.id,review],href:href(review),visual:<div className="flex items-center gap-3 rounded-xl bg-muted/50 p-4">
      {['Nova','Vega','Leo'].map((name,i)=><div key={name} className="flex flex-col items-center gap-1">
        <AgentAvatar agentId={current.team[i]!} className="size-8"/>{name}
      </div>)}
    </div>});
  return <><Story extra={!current.definition&&<details className="max-w-full"><summary className="cursor-pointer py-2 font-medium">{t('Own.more')}</summary><div className="flex flex-wrap gap-2"><FilmButton frames={frames} version={current.version}/><Lesson input={current.input}/><Button data-scene="" type="button" className="h-auto min-h-9 whitespace-normal" variant="outline" aria-expanded={depth} onClick={()=>toggle(!depth)}>{t('Visual.depth')}</Button></div></details>} label={t(baseline?'Visual.why':'Visual.math')} story={{schema:1,run:current.id,revision:current.revision,frames}}/>{depth&&<Depth input={current.input}/>}</>;
}
