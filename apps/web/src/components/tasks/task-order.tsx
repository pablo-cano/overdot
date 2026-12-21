'use client';

import {useState} from 'react';
import {useTranslations} from 'next-intl';
import {useRouter} from 'next/navigation';
import {ArrowDown,ArrowUp,RotateCcw} from 'lucide-react';
import {orderPanel,type OrderAction,type OrderPanel} from '@overdot/core';
import {post} from '@/lib/http-client';
import {TaskStatus} from './status';
import {Button} from '../ui/button';

export function TaskOrder(){
  const t=useTranslations();
  const router=useRouter();
  const [rows,show]=useState<OrderPanel['rows']>([]);
  const [message,set]=useState('');
  const [busy,wait]=useState(false);
  async function send(action:OrderAction){
    if(busy)return;
    wait(true);
    set('');
    const res=await post('/api/tasks/order',action,orderPanel);
    const fresh='error' in res?await post('/api/tasks/order',{action:'list'},orderPanel):res;
    const next='data' in fresh?fresh.data.rows:[];
    const index=action.action==='set'?next.findIndex(row=>row.id===action.id):-1;
    const moved=next[index];
    show(next);
    set('error' in fresh?t('Order.unavailable'):'error' in res?t('Order.conflict'):
      moved?t('Order.position',{title:moved.title,position:index+1,total:next.length}):action.action==='set'?t('Order.saved'):'');
    wait(false);
    if(action.action==='set')router.refresh();
  }
  return <details data-order="" className="rounded-2xl border p-4 text-sm" onToggle={e=>{if(e.currentTarget.open)void send({action:'list'});}}>
    <summary className="cursor-pointer font-semibold">{t('Order.title')}</summary>
    <p className="my-3 text-muted-foreground">{t('Order.help')}</p>
    <p role="status" aria-atomic="true" className="[overflow-wrap:anywhere]">{message}</p>
    {!message&&!busy&&!rows.length&&<p>{t('Tasks.empty')}</p>}
    <ul className="divide-y" aria-busy={busy}>
      {rows.map(r=>{
        const peers=rows.filter(q=>q.ready&&!q.aged&&q.priority===r.priority&&q.coding===r.coding);
        const index=peers.indexOf(r);
        const unavailable = [index < 1, index < 0 || index >= peers.length - 1, false];
        const perform=(move:Extract<OrderAction,{action:'set'}>['move'])=>send({action:'set',id:r.id,revision:r.revision,move});
        return <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
          <div className="min-w-0 flex-1 basis-44 [overflow-wrap:anywhere]"><strong>{r.title}</strong>
            <p className="text-xs text-muted-foreground">{r.ready?t(r.aged?'Order.age':'Order.ready'):<TaskStatus state={r.state}/>}</p>
          </div>
          <div className="flex flex-wrap gap-1" role="group" aria-label={r.title}>
            {(['high','normal','low'] as const).map((v,i)=><Button key={v} aria-disabled={busy} size="sm" aria-pressed={r.priority===1-i}
              variant={r.priority===1-i?'default':'outline'} onClick={()=>perform(v)}>{t(`Order.${v}`)}</Button>)}
            {(['up','down','reset'] as const).map((v,i)=><Button key={v} size="icon" variant="ghost" aria-label={t(`Order.${v}`)}
              aria-disabled={busy||unavailable[i]}
              className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
              onClick={()=>{if(!unavailable[i])void perform(v);}}>
              {i===0?<ArrowUp/>:i===1?<ArrowDown/>:<RotateCcw/>}</Button>)}
          </div>
        </li>;
      })}
    </ul>
  </details>;
}
