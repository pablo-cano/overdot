'use client';
import {useState} from 'react';
import {useTranslations} from 'next-intl';
import {formats,operators,matchesStep,acceptsResult,type Blueprint,type Condition,type blueprintSteps} from '@overdot/core';
import {Button} from './ui/button';
import {Input,Textarea} from './ui/fields';

type Rule=Condition['rules'][number];
const blank:Rule={path:'',op:'equals',type:'text',value:''};
const style='min-w-0 w-full rounded-lg border bg-background p-2';
export function BranchEditor({value,change}:{value?:Condition;change:(v?:Condition)=>void}){
  const t=useTranslations();
  const rules=value?.rules??[];
  function patch(index:number,fields:Partial<Rule>){
    if(value)change({...value,rules:rules.map((r,i)=>i===index?{...r,...fields}:r)});
  }
  return <div className="grid min-w-0 gap-2 sm:col-span-2">
    <label>{t('Branch.condition')}
      <select className={style} value={value?.mode??''} onChange={e=>change(e.target.value?{mode:e.target.value==='and'?'and':'or',rules:value?.rules??[blank]}:undefined)}>
        <option value="">—</option><option value="and">{t('Branch.and')}</option><option value="or">{t('Branch.or')}</option>
      </select>
    </label>
    {rules.map((r,i)=><div key={i} className="grid min-w-0 gap-2 sm:grid-cols-2">
      <label>{t('Branch.path')}<Input value={r.path} maxLength={120} onChange={e=>patch(i,{path:e.target.value})}/></label>
      <label>{t('Branch.type')}<select className={style} value={r.type} onChange={e=>patch(i,{type:e.target.value as Rule['type']})}>
        {formats.map(v=><option key={v} value={v}>{v==='boolean'?t('Branch.boolean'):t(`StudioPlan.${v}`)}</option>)}</select></label>
      <label>{t('Branch.operator')}<select className={style} value={r.op} onChange={e=>patch(i,{op:e.target.value as Rule['op']})}>
        {operators.map(v=><option key={v} value={v}>{t(`Branch.${v}`)}</option>)}</select></label>
      {!['exists','isEmpty'].includes(r.op)&&<label>{t('Fields.value')}<Input value={r.value} placeholder={r.type==='boolean'?'true / false':undefined} maxLength={120} onChange={e=>patch(i,{value:e.target.value})}/></label>}
      {value&&rules.length>1&&<Button variant="outline" onClick={()=>change({...value,rules:rules.filter((_,n)=>n!==i)})}>{t('Fields.remove')}</Button>}
    </div>)}
    {value&&rules.length<6&&<Button variant="outline" onClick={()=>change({...value,rules:[...rules,blank]})}>{t('Fields.add')}</Button>}
  </div>;
}

export function Simulation({steps,draft,ready}:{steps:ReturnType<typeof blueprintSteps>;draft:Blueprint;ready:boolean}){
  const t=useTranslations();
  const [results,set]=useState<string[]>([]);
  const path=[];
  for(const [i,s] of (steps??[]).entries()){
    const hit=matchesStep(s,results[i-1]??'');
    const objective=hit===undefined?undefined:hit?s.prompt:s.otherwise;
    const answer=results[i]??'';
    const failed=!!answer&&!!s.expect&&!acceptsResult(answer,s.expect,s.independent);
    path.push(<li key={i} className="grid min-w-0 gap-2 border-l-2 pl-3 [overflow-wrap:anywhere]">
      <strong>{i+1} · {draft.steps[i]?.role} · {hit===undefined?'?':hit?'✓':'✗'} {objective??t('Flow.stopped')}</strong>
      {objective&&s.review&&t('Blueprint.review')}
      {objective&&<label>{t('Branch.output')}<Textarea maxLength={4001} value={answer} onChange={e=>set([...results.slice(0,i),e.target.value])}/></label>}
      {failed&&t('Flow.failed')}
    </li>);
    if(!objective||failed||!answer.trim())break;
  }
  return <details className="min-w-0 rounded-xl border p-3">
    <summary className="cursor-pointer">{t('Branch.simulation')}</summary>
    <p>{t('Blueprint.cap')} · {draft.cap}</p>
    {!ready||!steps?<p role="status">{t('Errors.invalid')}</p>:<><p>{t('Branch.start')}</p><ol className="grid gap-3">{path}</ol><p>{t('Branch.end')}</p></>}
  </details>;
}
