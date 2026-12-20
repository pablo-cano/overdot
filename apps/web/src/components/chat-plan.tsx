'use client';

import { isTaskActive, type TaskSummary, type TurnSnapshot } from '@overdot/core';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { TaskStatus } from './tasks/status';
import { RefreshTaskList } from './tasks/refresh-list';
import { Choice } from './ui/choice';

const modes = ['auto','always','off'] as const;

export function ChatPlan({ id, turns, linked, inspect }: {
  id: string; turns: TurnSnapshot[]; linked: TaskSummary[];
  inspect: (id:string, button:HTMLElement) => void;
}) {
  const t = useTranslations();
  const key = 'plan.'+id;
  const [mode,set] = useState('auto');
  useEffect(()=>{
    try {
      const value = localStorage.getItem(key);
      set(modes.find(m=>m===value) ?? 'auto');
    } catch {}
  },[key]);
  const turn = turns.at(-1);
  if (!turn) return null;
  const tasks = [...new Map(linked.map(task=>[task.id,task])).values()].reverse();
  const visible = mode==='always' || (mode==='auto' && !!(tasks.length || turn.attachmentIds?.length || turn.search || turn.recall?.length));
  const sources = turn.search?.state;
  const plans = turns.filter(step=>step.id!==turn.id && (mode==='always'||step.attachmentIds?.length||step.search||step.recall?.length));
  const prior = plans.at(-1);
  return <section data-plan={mode} className="mt-4 rounded-xl border px-3 py-2 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-1">
      <label htmlFor="plan" className="font-medium">{t('Plan.title')}</label>
      <Choice id="plan" className="h-8 w-fit text-xs" value={mode} items={modes.map(value=>({value,label:t(`Plan.${value}`)}))}
        onChange={value=>{ set(value); try { localStorage.setItem(key,value); } catch {} }}/>
    </div>
    {visible && <>
      <RefreshTaskList active={tasks.some(task=>isTaskActive(task.state) && task.state!=='scheduled')}
        board={tasks.some(task=>task.state==='scheduled')}/>
      <ol className="mt-2 grid gap-2 [overflow-wrap:anywhere]" data-revision={turn.id}>
        <li key={turn.id} className="flex flex-wrap items-center gap-2">
          <span className="line-clamp-2 flex-1">{turn.prompt}</span>
          <TaskStatus state={turn.stopped?'cancelled':turn.state}/>
        </li>
        {!!turn.attachmentIds?.length && <li key={turn.id+'-files'}>{t('StudioChat.selectedFiles',{count:turn.attachmentIds.length})}</li>}
        {sources && <li key={turn.id+'-sources'} className="flex flex-wrap items-center gap-2">
          {t('StudioChat.tabs.sources')}
          <TaskStatus state={sources==='completed'?'completed':sources==='searching'||sources==='retrieving'?'running':'failed'}/>
        </li>}
        <li key={turn.id+'-answer'}>
          <button type="button" className="underline underline-offset-4" onClick={event=>inspect(turn.id,event.currentTarget)}>{t('Plan.inspect')}</button>
        </li>
      </ol>
      {!!tasks.length && <details open className="mt-3">
        <summary className="cursor-pointer text-xs text-muted-foreground">{t('Plan.tasks')}</summary>
        <ol className="mt-2 grid gap-1.5">
          {tasks.map(task=><li key={task.id}>
            <Link href={'/workspace/tasks/'+task.id} prefetch={false} className="flex flex-wrap items-center justify-between gap-1 hover:underline">
              <span className="min-w-0 flex-1 truncate">{task.title}</span><TaskStatus state={task.state}/>
            </Link>
          </li>)}
        </ol>
      </details>}
      {prior && <details className="mt-2 text-xs text-muted-foreground">
        <summary className="cursor-pointer">{t('Plan.previous')}</summary>
        <p className="line-clamp-2 [overflow-wrap:anywhere]">{prior.prompt}</p>
        <button type="button" className="underline" onClick={event=>inspect(prior.id,event.currentTarget)}>{t('Plan.inspect')}</button>
      </details>}
    </>}
  </section>;
}
