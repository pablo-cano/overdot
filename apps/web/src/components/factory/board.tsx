import {useFlow} from '../flows';
import {Button} from '../ui/button';
import {Textarea} from '../ui/fields';
import {taskSnapshotSchema} from '@overdot/core';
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
    {runs.length>1&&<Comparison runs={runs}/>}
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
            <ol className="flex flex-wrap gap-1">
              {Array.from({length:run.total},(_,i)=>{
                const receipt=run.trail.findLast(r=>r.step===i+1);
                const active=run.position===i;
                const task=active?run.task:receipt?.task;
                const label=t('Flow.step',{number:i+1});
                return <li key={i} aria-current={active?'step':undefined} className={'rounded-md px-2 py-1 text-xs '+(active?'bg-primary text-primary-foreground':receipt?'bg-teal-500/15':'bg-muted')}>
                  {task?<a href={'/workspace/tasks/'+task} aria-label={label} className="underline">{i+1}</a>:i+1}
                </li>;
              })}
            </ol>
            <progress className="w-full accent-teal-600" aria-label={run.title} max={run.total} value={run.status==='done'?run.total:run.status==='waiting'?run.position+1:run.position}/>
            <span className="text-xs">{t('Playback.requests')} · {run.requests}/{run.cap}</span>
            {run.status==='waiting'&&<a className="rounded-lg bg-amber-500/15 p-2 font-semibold underline" href={'/workspace/tasks?view=office#flow-'+run.id}>{t('Blueprint.review')} · {run.position+2}</a>}
            <a className="underline" href={'/workspace/tasks/'+run.task}>{t('Approvals.openTask')}</a>
            {run.recovery!==null&&<Recovery key={run.task} item={run}/>}
          </article>)}
        </section>;
      })}
    </div>
  </section>;
}

async function snapshot(id:string){
  const res=await fetch('/api/tasks/'+id,{cache:'no-store'});
  if(!res.ok)throw new Error();
  const task=taskSnapshotSchema.parse(await res.json());
  if(task.id!==id)throw new Error();
  return task;
}

function Recovery({item}:{item:Run}){
  const {pending,run,error}=useFlow();
  const t=useTranslations();
  const [objective,edit]=useState<string>();
  const [invalid,warn]=useState(false);
  return <details>
    <summary className="cursor-pointer font-semibold">{t('Reliability.revise')}</summary>
    <p className="my-2 text-xs">{t('Factory.recoveryHint')}</p>
    {objective===undefined?<Button variant="outline" onClick={async()=>{
      try{edit((await snapshot(item.task)).objective);warn(false);}catch{warn(true);}
    }}>{t('Tasks.objective')}</Button>:<form className="grid gap-2" onSubmit={event=>{
      event.preventDefault();
      if(item.recovery===null||!objective.trim()||!confirm(t('Factory.recoveryHint')))return;
      run({action:'recover',id:item.id,task:item.task,revision:item.recovery,objective});
    }}>
      <label>{t('Tasks.objective')}<Textarea required maxLength={4000} value={objective} onChange={e=>edit(e.target.value)}/></label>
      <Button disabled={pending||!objective.trim()}>{t('Reliability.recover')}</Button>
    </form>}
    {invalid&&<p role="alert">{t('Errors.invalid')}</p>}
    {error}
  </details>;
}

function Comparison({runs}:{runs:Run[]}){
  const t=useTranslations();
  const [first,select]=useState(()=>runs.find(r=>runs.some(other=>other.id!==r.id&&other.blueprint===r.blueprint))?.id??runs[0]!.id);
  const a=runs.find(r=>r.id===first)??runs[0]!;
  const [second,choose]=useState('');
  const others=runs.filter(r=>r.id!==a.id&&r.blueprint===a.blueprint);
  const b=others.find(r=>r.id===second)??others[0];
  return <details className="min-w-0 rounded-xl border bg-card p-3">
    <summary className="cursor-pointer font-semibold">{t('Factory.compareRuns')}</summary>
    <div className="my-3 grid min-w-0 gap-3 sm:grid-cols-2">
      {([runs,others] as const).map((options,i)=><label key={i}>{t(i?'Factory.after':'Factory.before')}
        <select className="block w-full min-w-0 rounded-lg border bg-background p-2" value={i?b?.id??'':a.id} onChange={e=>(i?choose:select)(e.target.value)}>
          {options.map(r=><option key={r.id} value={r.id}>{r.title} · v{r.revision} · {r.id.slice(0,8)} · {t(`Flow.${r.status}`)}</option>)}
        </select>
      </label>)}
    </div>
    {b?<Pair key={a.task+b.task+a.state+b.state} runs={[a,b]}/>:<p>{t('Factory.compareRuns')} · 1/2</p>}
  </details>;
}

function Pair({runs}:{runs:[Run,Run]}){
  const t=useTranslations();
  const [replies,show]=useState<Record<string,string>>({});
  const [loading,busy]=useState(false);
  const [failed,warn]=useState(false);
  return <>
    <Button variant="outline" disabled={loading} onClick={async()=>{
      busy(true);warn(false);show({});
      try{
        const results=await Promise.all(runs.map(async r=>{
          const task=await snapshot(r.task);
          return [r.task,task.attempts.at(-1)?.reply??''] as const;
        }));
        show(Object.fromEntries(results));
      }catch{warn(true);}finally{busy(false);}
    }}>{t('Factory.results')}</Button>
    {failed&&<p role="alert">{t('Errors.invalid')}</p>}
    <div className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2">
      {runs.map(r=><section key={r.id} className="grid min-w-0 content-start gap-2 rounded-lg bg-muted p-3">
        <a className="underline" href={'/workspace/tasks/'+r.task}>{r.position+1} · {r.role} · {t(`Flow.${r.status}`)}</a>
        <span>{t('Playback.requests')} · {r.requests}/{r.cap}</span>
        {r.trail.map(entry=><a key={entry.task} className="text-xs underline" href={'/workspace/tasks/'+entry.task}>
          {entry.step} · {entry.result==='failed'?t('Flow.failed'):t(`Factory.${entry.result}`)}
          {entry.branch==='otherwise'?' · '+t('Factory.alternate'):entry.branch==='primary'?' · '+t('Factory.normal'):''}
        </a>)}
        {Object.hasOwn(replies,r.task)&&<pre className="max-h-72 overflow-auto whitespace-pre-wrap break-all">{replies[r.task]||'—'}</pre>}
      </section>)}
    </div>
  </>;
}

type Metric=Awaited<ReturnType<typeof blueprintView>>['metrics'][number];
export function Performance({rows,agents}:{rows:Metric[];agents:Staff}){
  const t=useTranslations();
  return <details className="min-w-0 rounded-xl border p-3" data-performance="">
    <summary className="cursor-pointer font-semibold">{t('Factory.metrics')} · {rows.length}</summary>
    <p className="my-2 text-sm">{t('Factory.rates')}</p>
    <div className="grid gap-3 md:grid-cols-2">
      {rows.map(row=><Estimate key={JSON.stringify([row.agent,row.provider,row.model])} row={row} name={agents.find(a=>a.id===row.agent)?.name??'—'}/>)}
    </div>
  </details>;
}
function Estimate({row,name}:{row:Metric;name:string}){
  const t=useTranslations();
  const [rates,change]=useState(['','']);
  const cost=row.input!==null&&row.output!==null&&rates.every(rate=>rate!==''&&Number.isFinite(Number(rate))&&Number(rate)>=0)
    ?(row.input*Number(rates[0])+row.output*Number(rates[1]))/1e6:undefined;
  return <section className="grid min-w-0 gap-2 rounded-xl bg-muted p-3">
    <strong>{name} · {row.provider} · {row.model??'—'}</strong>
    <span>{t('Factory.duration')} · {row.finished} / {row.seconds?.toFixed(2)??'—'}</span>
    <span>{t('Playback.requests')} · {row.requests}</span>
    <div className="grid grid-cols-2 gap-3">{rates.map((rate,i)=><label key={i}>
      {t(i?'Factory.priceOut':'Factory.priceIn')} · {i?row.output??'—':row.input??'—'}
      <input className="block w-full rounded-lg border bg-background p-2" value={rate} type="number" step="any" min="0"
        onChange={e=>change(rates.map((v,n)=>n===i?e.target.value:v))}/>
    </label>)}</div>
    <output className="font-semibold tabular-nums">≈ USD {cost!==undefined&&Number.isFinite(cost)?cost.toFixed(6):'—'}</output>
  </section>;
}
