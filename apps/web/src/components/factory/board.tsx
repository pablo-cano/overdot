import {useState} from 'react';
import {useTranslations} from 'next-intl';
import {Columns3} from 'lucide-react';
import type {blueprintView} from '@overdot/db/workspace';

export type Run=Awaited<ReturnType<typeof blueprintView>>['runs'][number];
export type Staff={id:string;name:string}[];

export function Board({runs,agents}:{runs:Run[];agents:Staff}){
  const t=useTranslations();
  const [filter,search]=useState('');
  const people=new Map(agents.map(a=>[a.id,a.name]));
  const lanes=['running','waiting','failed','done'] as const;
  const visible=runs.filter(r=>[r.title,r.role,people.get(r.agent),r.id].join(' ').toLowerCase().includes(filter.trim().toLowerCase()));
  return <section data-board="" className="grid min-w-0 gap-3 rounded-xl border bg-sidebar p-3">
    <h3 className="flex items-center gap-2 text-base font-semibold"><Columns3 size={18}/>{t('Factory.board')} · {visible.length}</h3>
    <p className="text-xs text-muted-foreground">{t('Factory.recent')}</p>
    <input type="search" aria-label={t('Common.searchOptions')} placeholder={t('Common.searchOptions')} className="min-w-0 rounded-lg border bg-background p-2" value={filter} onChange={e=>search(e.target.value)}/>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {lanes.map((lane,i)=>{
        const cards=visible.filter(r=>(r.status==='stopped'?'failed':r.held&&r.status==='running'?'waiting':r.status)===lane);
        return <section key={lane} className={'grid min-w-0 content-start gap-2 rounded-lg border-t-4 p-2 '+['border-sky-500','border-amber-500','border-rose-500','border-teal-500'][i]}>
          <h4 className="font-semibold">{t(`Flow.${lane}`)}{i===2?' / '+t('Flow.stopped'):''} · {cards.length}</h4>
          {!cards.length&&<span className="text-muted-foreground">—</span>}
          {cards.map(run=><article key={run.id} className="grid min-w-0 gap-2 rounded-lg border bg-card p-3 shadow-sm">
            <a className="font-semibold underline" href={'/workspace/tasks?view=office#flow-'+run.id}>{run.title} · v{run.revision}</a>
            <span className="text-xs">{run.id.slice(0,8)} · {t(`Flow.${run.status}`)} {run.held&&t('Factory.held')}</span>
            <span>{run.position+1}/{run.total} · {run.role} · {people.get(run.agent)??'—'}</span>
            <progress className="w-full accent-teal-600" aria-label={run.title} max={run.total} value={run.status==='done'?run.total:run.position}/>
            <span className="text-xs">{t('Playback.requests')} · {run.requests}/{run.cap}</span>
            <a className="underline" href={'/workspace/tasks/'+run.task}>{t('Approvals.openTask')}</a>
          </article>)}
        </section>;
      })}
    </div>
  </section>;
}
