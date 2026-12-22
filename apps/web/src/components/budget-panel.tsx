'use client';

import { remaining } from './dot/cost';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {useTranslations} from 'next-intl';
import {budgetRow,type BudgetRow} from '@overdot/core';
import {post} from '@/lib/http-client';
import {Button} from './ui/button';

function Editor({row,tell}:{row:BudgetRow;tell:(message:string)=>void}){
  const t=useTranslations();
  const router=useRouter();
  const [cap,set]=useState(String(row.limit??''));
  const [busy,wait]=useState(false);
  const name=row.name??t('Agents.defaultName');
  async function save(reset:boolean){
    const {scope,id,revision,used}=row;
    if(busy)return;
    wait(true);
    const change=await post('/api/budgets',{scope,id,revision,used,limit:cap===''?null:Number(cap),reset},budgetRow);
    tell('error' in change?t('Controls.conflict'):t('Controls.saved'));
    router.refresh();
    wait(false);
  }
  return <form className="flex flex-wrap items-center gap-2 py-3" onSubmit={e=>{e.preventDefault();void save(false);}}>
    <div className="min-w-0 flex-1 basis-36 [overflow-wrap:anywhere]">
      <strong>{name}</strong>
      <p className="text-xs text-muted-foreground">{row.limit===null?t('Budgets.none'):t('Budgets.count',{used:row.used,total:row.limit})+' · '+t('Dot.remaining',{count:remaining([row])??0})}</p>
    </div>
    <input className="h-9 w-28 rounded-lg border bg-background px-2" aria-label={t('Budgets.cap',{name})} placeholder={t('Budgets.none')}
      inputMode="numeric" pattern="[0-9]{1,7}" maxLength={7} value={cap} onChange={e=>set(e.target.value)}/>
    <Button size="sm" disabled={busy||!/^\d{0,7}$/.test(cap)||Number(cap)>1000000}>{t('Budgets.save')}</Button>
    <Button type="button" size="sm" variant="outline" disabled={busy||!row.used||String(row.limit)!==cap} onClick={()=>void save(true)}>{t('Controls.reset')}</Button>
  </form>;
}

export function BudgetPanel({rows}:{rows:BudgetRow[]}){
  const t=useTranslations('Budgets');
  const [message,tell]=useState('');
  return <details data-budgets="" className="rounded-xl border p-4">
    <summary className="cursor-pointer font-semibold">{t('title')}</summary>
    <p className="my-3 text-muted-foreground">{t('help')}</p>
    <p role="status">{message}</p>
    {(['agent','project'] as const).map(scope=><fieldset key={scope} className="mt-4 min-w-0 divide-y">
      <legend className="font-semibold">{t(scope)}</legend>
      {rows.filter(row=>row.scope===scope).map(row=><Editor tell={tell} key={row.id+'-'+row.revision+'-'+row.used} row={row}/>)}
    </fieldset>)}
  </details>;
}
