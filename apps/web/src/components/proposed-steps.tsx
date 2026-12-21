'use client';

import {useState} from 'react';
import {useTranslations} from 'next-intl';
import Link from 'next/link';
import {ListChecks,Plus,X} from 'lucide-react';
import {Button} from './ui/button';
import {Textarea} from './ui/fields';
import {useFlow} from './flows';

export function ProposedSteps({conversationId,agent,prompt}:{conversationId:string;agent:string;prompt:string}){
  const t=useTranslations('Propose');
  const {pending,run,error}=useFlow();
  const [lines,edit]=useState(['','']);
  const [preview,confirm]=useState('');
  const [accepted,set]=useState('');
  return <details data-propose="" className="mt-4 rounded-xl border p-3 text-sm">
    <summary className="cursor-pointer font-semibold"><ListChecks className="me-2 inline size-4"/>{t('title')}</summary>
    <div className="mt-3 grid gap-3">
      <p className="text-muted-foreground">{t('help')}</p>
      {accepted&&<Link className="underline" href={'/workspace/tasks#flow-'+accepted}>{t('open')}</Link>}
      {!preview&&<Button variant="outline" className="h-auto w-fit whitespace-normal" size="sm" onClick={()=>edit([prompt,...lines.slice(1)])}>{t('use')}</Button>}
      {lines.map((value,i)=><div className="flex items-start gap-2" key={i}>
        <strong className="mt-2">{i+1}</strong>
        {preview?<p className="min-w-0 whitespace-pre-wrap py-2 [overflow-wrap:anywhere]">{value}</p>:
        <Textarea aria-label={t('step',{n:i+1})} rows={2} value={value} onChange={e=>edit(lines.map((v,j)=>j===i?e.target.value:v))}/>}
        {!preview&&lines.length>2&&<Button variant="ghost" size="icon" aria-label={t('remove',{n:i+1})} onClick={()=>edit(lines.filter((_,j)=>i!==j))}><X/></Button>}
      </div>)}
      <div className="flex flex-wrap gap-2">
        {preview?<><Button variant="outline" disabled={pending} onClick={()=>confirm('')}>{t('edit')}</Button>
          <Button disabled={pending} onClick={()=>run({action:'chain',agent,conversationId,id:preview,
            steps:lines.map((prompt,i)=>({prompt,review:i>0}))},id=>{set(id);edit(['','']);confirm('');})}>{t('run')}</Button></>:
          <><Button variant="outline" disabled={lines.length>=8} onClick={()=>edit([...lines,''])}><Plus/>{t('add')}</Button>
          <Button disabled={lines.some(v=>!v.trim())} onClick={()=>confirm(crypto.randomUUID())}>{t('preview')}</Button></>}
      </div>
      {error}
    </div>
  </details>;
}
