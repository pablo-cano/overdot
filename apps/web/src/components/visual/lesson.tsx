'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { compareAtlas, type AtlasInput } from '@overdot/core';
import { Button } from '../ui/button';

export function Lesson({input}:{input:AtlasInput}){
  const t=useTranslations();
  const locale=useLocale();
  const [page,go]=useState(0);
  const [answer,choose]=useState('');
  const target=useRef<SVGRectElement>(null);
  const result=compareAtlas(input,locale);
  const fraction=(i:number)=>input[i*2]!/input[i*2+1]!;
  useEffect(()=>{
    if(page<1 || page>2 || matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const rect=target.current;
    if(!rect)return;
    let animation:Animation|undefined;
    let stopped=false;
    const stop=()=>{stopped=true;animation?.cancel();};
    document.addEventListener('visibilitychange',stop);
    import('@motion-canvas/core/lib/tweening/timingFunctions').then(({easeInOutCubic})=>{
      if(stopped||document.hidden)return;
      animation=rect.animate(Array.from({length:31},(_,i)=>({transform:'scaleX('+easeInOutCubic(i/30)+')'})),{duration:900});
    }).catch(()=>{});
    return ()=>{stop();document.removeEventListener('visibilitychange',stop);};
  },[page]);
  if(!page)return <Button variant="outline" type="button" className="h-auto min-h-9 whitespace-normal" data-lesson="" onClick={()=>go(1)}>{t('Visual.lesson')}</Button>;
  const i=page-1;
  return <section data-slide={page} className="grid w-full gap-4 rounded-xl border bg-card p-4" aria-live="polite">
    <strong>{t('Visual.lesson')} · {page}/3</strong>
    {page<3?<div className="grid gap-3">
      <p>{t('Visual.divide')}</p>
      <strong className="text-xl tabular-nums">{i?'B':'A'} · {input[i*2]} / {input[i*2+1]} × 100 ≈ {i?result.b:result.a}%</strong>
      <svg viewBox="0 0 300 18" className="w-full" aria-hidden="true">
        <rect width="300" height="18" rx="5" fill="currentColor" opacity=".1"/>
        <rect ref={target} width={fraction(i)*300} height="18" rx="5" fill={i?'#8060da':'#0c8976'}/>
      </svg>
    </div>:<>
      <p>{t('Visual.quiz')}</p>
      <p className="tabular-nums">A · {input[0]}/{input[1]}　 B · {input[2]}/{input[3]}</p>
      <div className="flex flex-wrap gap-2">{['A','B','='].map(value=><Button type="button" key={value} aria-pressed={answer===value}
        variant={answer===value?'default':'outline'} onClick={()=>choose(value)}>{value==='='?t('Lab.tie'):value}</Button>)}</div>
      {answer&&<p data-feedback="">{t(answer===result.leader?'Visual.right':'Visual.retry')} · {result.leader==='='?t('Lab.tie'):t('Lab.lead',{market:result.leader,delta:result.delta})}</p>}
    </>}
    <div className="flex flex-wrap gap-2">
      {page>1&&<Button variant="outline" type="button" onClick={()=>go(page-1)}>{t('Visual.back')}</Button>}
      {page<3&&<Button type="button" data-continue="" onClick={()=>go(page+1)}>{t('Visual.continue')}</Button>}
      <Button variant="ghost" type="button" onClick={()=>{go(0);choose('');}}>{t('Visual.close')}</Button>
    </div>
  </section>;
}
