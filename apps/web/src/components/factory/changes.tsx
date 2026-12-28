import {useState} from 'react';
import {useTranslations} from 'next-intl';
import {comparePlans,type Blueprint} from '@overdot/core';

export function Changes({base,draft,revision}:{base:Blueprint;draft:Blueprint;revision:number}){
  const t=useTranslations();
  const [risks,filter]=useState(false);
  const changes=comparePlans(base,draft);
  const fields={
    name:t('Blueprint.name'),description:t('Blueprint.description'),cap:t('Blueprint.cap'),quorum:t('Team.quorum'),
    format:t('Blueprint.format'),topic:t('Blueprint.example'),parameters:t('StudioPlan.inputs'),steps:t('Blueprint.steps'),
    role:t('Blueprint.role'),prompt:t('Tasks.objective'),review:t('Blueprint.review'),source:t('Fields.source'),
    independent:t('Blueprint.independent'),manual:t('Blueprint.manual'),alternative:t('Reliability.alternative'),
    condition:t('Branch.condition'),when:t('Flow.when'),otherwise:t('Flow.otherwise'),expect:t('CaseBook.expected'),skill:t('Learn.skill'),
  };
  return <details data-changes="" className="min-w-0 rounded-xl border p-3">
    <summary className="cursor-pointer font-semibold">{t('Factory.diff')} · v{revision} · {changes.length||t('Factory.same')}</summary>
    {changes.some(c=>c.risk)&&<p className="my-3 rounded-lg bg-amber-500/15 p-3">{t('Factory.risk')}</p>}
    <div className="my-3 flex flex-wrap items-center gap-2">
      {[-1,...draft.steps.map((_,i)=>i),...base.steps.slice(draft.steps.length).map((_,i)=>draft.steps.length+i)].map(i=>{
        const edits=changes.filter(c=>c.index===i);
        if(!edits.length)return null;
        return <span key={i} className={'rounded-lg px-2 py-1 '+(edits.some(c=>c.risk)?'bg-amber-500/15':'bg-teal-500/10')}>
          {i<0?t('Blueprint.name'):(i+1)+' · '+(draft.steps[i]??base.steps[i])?.role} · {edits.length}
        </span>;
      })}
    </div>
    {changes.some(c=>c.risk)&&<label><input type="checkbox" checked={risks} onChange={e=>filter(e.target.checked)}/> {t('Factory.risksOnly')}</label>}
    {changes.filter(c=>!risks||c.risk||!changes.some(d=>d.risk)).map(c=><div key={c.index+c.key} className="mt-3 grid min-w-0 gap-2 sm:grid-cols-2">
      <strong className="sm:col-span-2">{c.index>=0?t('Flow.step',{number:c.index+1})+' · ':''}{fields[c.key]}</strong>
      {(['before','after'] as const).map(k=><div key={k} className={k==='before'?'rounded-lg bg-muted p-3':'rounded-lg bg-teal-500/10 p-3'}>
        <span className="text-xs">{t(`Factory.${k}`)}</span>
        <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all">{c[k]}</pre>
      </div>)}
    </div>)}
  </details>;
}
