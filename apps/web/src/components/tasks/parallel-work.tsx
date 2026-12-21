'use client';

import {useEffect,useState} from 'react';
import {useTranslations} from 'next-intl';
import Link from 'next/link';
import {isTaskActive,parallelPanel,type ParallelPanel} from '@overdot/core';
import {post} from '@/lib/http-client';
import {useFlow} from '../flows';
import {Button} from '../ui/button';
import {Choice} from '../ui/choice';
import {Textarea} from '../ui/fields';
import {TaskStatus} from './status';

type Option={id:string;name:string|null};
export function ParallelWork({agents,projects}:{agents:Option[];projects:Option[]}){
  const t=useTranslations();
  const [branches,edit]=useState(agents.slice(0,2).map(a=>({agent:a.id,role:''})));
  const [open,toggle]=useState(false);
  const [groups,show]=useState<ParallelPanel['groups']>([]);
  const [pages,page]=useState<string[]>([]);
  const [more,hasMore]=useState(false);
  const [version,refresh]=useState(0);
  const [failed,warn]=useState(false);
  const [objective,set]=useState('');
  const [project,pick]=useState('none');
  const [id,identify]=useState('');
  const {run,pending,error}=useFlow();
  const ready=branches.length>=2&&branches.every(b=>b.role.trim())&&objective.trim()&&new Set(branches.map(b=>b.agent)).size===branches.length;
  const next=agents.find(a=>!branches.some(b=>b.agent===a.id));
  const options=(list:Option[])=>list.map(x=>({value:x.id,label:x.name??t('Agents.defaultName')}));
  useEffect(()=>{
    if(!open)return;
    const controller=new AbortController();
    let timer:ReturnType<typeof setTimeout>;
    async function read(){
      if(document.hidden){timer=setTimeout(read,5000);return;}
      const res=await post('/api/parallel',{after:pages.at(-1)},parallelPanel,false,controller.signal);
      if(controller.signal.aborted)return;
      warn('error' in res);
      if('error' in res){hasMore(false);return show([]);}
      show(res.data.groups);hasMore(res.data.more);
      if(res.data.groups.some(g=>g.items.some(i=>isTaskActive(i.state))))timer=setTimeout(read,5000);
    }
    void read();
    return ()=>{controller.abort();clearTimeout(timer);};
  },[open,version,pages]);
  return <details data-parallel="" className="my-3 min-w-0 rounded-2xl border p-4 text-sm" onToggle={e=>toggle(e.currentTarget.open)}>
    <summary className="cursor-pointer font-semibold">{t('Parallel.title')}</summary>
    {open&&<><p className="my-3 text-muted-foreground">{t('Parallel.help')}</p>
    {agents.length<2?<p>{t('Parallel.need')}</p>:<fieldset disabled={pending} className="grid min-w-0 gap-3">
      <label className="grid gap-1">{t('Parallel.goal')}
        <Textarea maxLength={2000} value={objective} onChange={e=>{set(e.target.value);identify('');}}/>
      </label>
      <label htmlFor="shared-project">{t('Parallel.project')}</label>
      <Choice id="shared-project" value={project} onChange={v=>{pick(v);identify('');}}
        items={[{value:'none',label:t('Parallel.none')},...options(projects)]}/>
      <div className="grid gap-3 sm:grid-cols-2">
        {branches.map((b,i)=>{
          const update=(patch:Partial<typeof b>)=>{edit(branches.map((item,k)=>k===i?{...item,...patch}:item));identify('');};
          return <div key={i} className="grid min-w-0 gap-2 rounded-xl border bg-muted/40 p-3">
            <label htmlFor={'branch-'+i}>{t('Parallel.branch',{n:i+1})}</label>
            <Choice id={'branch-'+i} value={b.agent} items={options(agents)} onChange={agent=>update({agent})}/>
            <Textarea value={b.role} maxLength={1000} placeholder={t('Parallel.role')} aria-label={t('Parallel.role')+' '+(i+1)} onChange={e=>update({role:e.target.value})}/>
          </div>;
        })}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={!next||branches.length>=4} onClick={()=>{if(next)edit([...branches,{agent:next.id,role:''}]);identify('');}}>{t('Controls.add')}</Button>
        <Button size="sm" variant="outline" disabled={branches.length<=2} onClick={()=>{edit(branches.slice(0,-1));identify('');}}>{t('Controls.remove')}</Button>
        <Button disabled={!ready||pending} size="sm" onClick={()=>{
          const request=id||crypto.randomUUID();
          identify(request);
          run({action:'parallel',id:request,objective,branches,project:project==='none'?undefined:project},()=>{
            page([]);refresh(n=>n+1);set('');identify('');edit(branches.map(b=>({...b,role:''})));
          });
        }}>{t('Parallel.start')}</Button>
      </div>
    </fieldset>}
    {error}
    <Button className="mt-3" size="sm" variant="outline" onClick={()=>refresh(n=>n+1)}>{t('Office.refresh')}</Button>
    {failed&&<p role="alert">{t('Controls.refresh')}</p>}
    {groups.map(g=>{
      const complete=g.items.filter(i=>i.state==='completed').length;
      const incomplete=g.items.some(i=>i.state==='failed'||i.state==='cancelled');
      const settled=g.items.every(i=>['failed','cancelled','completed'].includes(i.state));
      return <article key={g.id} className="mt-4 grid min-w-0 gap-3 border-t pt-4 [overflow-wrap:anywhere]">
        <h3 className="font-semibold">{g.objective} · {complete}/{g.items.length}</h3>
        <div className="grid gap-3 sm:grid-cols-2">{g.items.map(i=><Link className="grid min-w-0 content-start gap-2 rounded-xl border p-3 hover:bg-muted" key={i.id} href={'/workspace/tasks/'+i.id}>
          <div className="flex flex-wrap items-center justify-between gap-2"><strong>{i.name??t('Agents.defaultName')}</strong><TaskStatus state={i.state}/></div>
          <span>{i.role}</span>{i.result&&<span className="line-clamp-4 text-xs text-muted-foreground">{i.result}</span>}
        </Link>)}</div>
        {g.review?<div><strong>{t(g.incomplete?'Again.closed':'Parallel.finish')}</strong><p className="whitespace-pre-wrap">{g.review}</p></div>:settled?
          <form className="grid gap-2" onSubmit={e=>{e.preventDefault();const review=String(new FormData(e.currentTarget).get('review')).trim();
            if(review)run({action:'closeGroup',id:g.id,review,...(incomplete&&{incomplete:true as const})},()=>refresh(n=>n+1));}}>
            {incomplete&&<p>{t('Again.warning')}</p>}
            <Textarea name="review" maxLength={1200} required placeholder={t(incomplete?'Again.reason':'Parallel.note')} aria-label={t(incomplete?'Again.reason':'Parallel.note')}/>
            <Button className="w-fit" disabled={pending}>{t(incomplete?'Again.stop':'Parallel.finish')}</Button>
          </form>:g.items.some(i=>i.state==='failed'||i.state==='cancelled')?<p>{t('Parallel.incomplete')}</p>:null}
      </article>;
    })}
    <div className="mt-4 flex flex-wrap gap-2">
      {pages.length>0&&<Button variant="outline" onClick={()=>{show([]);page(pages.slice(0,-1));}}>{t('Again.newer')}</Button>}
      {more&&groups.length>0&&<Button variant="outline" onClick={()=>{show([]);page([...pages,groups.at(-1)!.id]);}}>{t('Again.older')}</Button>}
    </div>
    </>}
  </details>;
}
