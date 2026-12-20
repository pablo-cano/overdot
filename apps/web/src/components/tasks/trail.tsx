'use client';
import { idSchema } from '@overdot/core';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

const base='/workspace/tasks';
function target(search:string) {
  const params=new URLSearchParams(search);
  const out=new URLSearchParams();
  for(const key of ['agent','project','before']) {
    const id=idSchema.safeParse(params.get(key));
    if(id.success) out.set(key,id.data);
  }
  const q=params.get('q');
  if(q && q.length<=160 && !q.includes('\0')) out.set('q',q);
  const view=params.get('view');
  if(view==='board'||view==='office') out.set('view',view);
  const state=params.get('state');
  if(state && /^[a-z_]{1,24}$/.test(state)) out.set('state',state);
  return base+(out.size?'?'+out:'');
}

export function TaskTrail({scope, origin=false}:{scope:string; origin?:boolean}) {
  const [back,set]=useState('');
  const t=useTranslations();
  useEffect(()=>{
    const key='task-trail.'+scope;
    if(!origin) {
      try {
        const previous=sessionStorage.getItem(key);
        if(previous) set(target(previous));
      } catch {}
      return;
    }
    function remember(event:MouseEvent) {
      const link=event.target instanceof Element ? event.target.closest('a') : null;
      if (!link || link.origin!==location.origin || !/^\/workspace\/(tasks|approvals|map)(\/|$)/.test(link.pathname)) return;
      try {
        sessionStorage.setItem(key,location.search);
        sessionStorage.setItem(key+'.position',String(window.scrollY));
        const match=idSchema.safeParse(link.pathname.split('/')[3]??new URLSearchParams(link.search).get('task'));
        if(match.success) sessionStorage.setItem(key+'.task',match.data);
      } catch {}
    }
    let timer:number|undefined;
    try {
      const id=idSchema.safeParse(sessionStorage.getItem(key+'.task'));
      const y=Number(sessionStorage.getItem(key+'.position'));
      if (id.success) timer=window.setTimeout(()=>{
        const link=document.querySelector<HTMLAnchorElement>(`a[href="/workspace/tasks/${id.data}"]`);
        if(link && document.activeElement===document.body) {
          link.focus({preventScroll:true});
          if(sessionStorage.getItem(key)===location.search && Number.isFinite(y)) window.scrollTo(0,y);
          else link.scrollIntoView({block:'nearest'});
        }
      },350);
    } catch {}
    document.addEventListener('click',remember,true);
    return ()=>{clearTimeout(timer);document.removeEventListener('click',remember,true);};
  },[scope,origin]);
  return back && back!==base ? <Link className="text-sm font-medium underline underline-offset-4" href={back}>{t('Office.returnTo')}</Link> : null;
}
