'use client';
import {useState} from 'react';
import {useTranslations} from 'next-intl';
import {acceptsResult,validCriterion} from '@overdot/core';
import {Button} from '../ui/button';
import {Input,Textarea} from '../ui/fields';

const modes=['range','exact','currency','date','required'] as const;
export function Criterion({apply}:{apply:(rule:string)=>void}){
  const t=useTranslations();
  const [mode,pick]=useState<typeof modes[number]>('range');
  const [key,field]=useState('result'), [answer,fill]=useState('{"result":121}');
  const [low,from]=useState('0'), [high,to]=useState('121');
  const spec=mode==='range'?{ranges:{[key]:[low?Number(low):null,high?Number(high):null]}}:
    {[mode==='date'?'dates':mode==='currency'?'currencies':'required']:[key]};
  const rule=mode==='exact'?'@exact '+key.trim():'@json '+JSON.stringify(spec);
  const valid=rule.length<=120&&validCriterion(rule)&&!!key.trim()&&key!=='__proto__';
  const passed=valid&&answer.trim()&&acceptsResult(answer,rule);
  return <details className="min-w-0 rounded-xl border p-3 sm:col-span-2" data-criterion="">
    <summary className="cursor-pointer font-semibold">{t('Factory.builder')}</summary>
    <div className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2">
      <label>{t('Branch.type')}
        <select className="w-full rounded-lg border bg-background p-2" value={mode} onChange={e=>pick(e.target.value as typeof mode)}>
          {modes.map(m=><option key={m} value={m}>{m==='date'||m==='required'?t(`StudioPlan.${m}`):t(`Factory.${m}`)}</option>)}
        </select>
      </label>
      <label>{mode==='exact'?t('CaseBook.expected'):t('Factory.key')}<Input maxLength={113} value={key} onChange={e=>field(e.target.value)}/></label>
      {mode==='range'&&<>
        <label>{t('Factory.lower')}<Input type="number" step="any" value={low} onChange={e=>from(e.target.value)}/></label>
        <label>{t('Factory.upper')}<Input type="number" step="any" value={high} onChange={e=>to(e.target.value)}/></label>
      </>}
      <label>{t('Branch.output')}<Textarea value={answer} maxLength={4000} onChange={e=>fill(e.target.value)}/></label>
      <output className="grid min-w-0 content-center gap-2 rounded-lg bg-muted p-3">
        <code className="break-all">{rule}</code>
        <strong>{!valid?t('Errors.invalid'):!answer.trim()?'—':passed?'✓ '+t('Factory.pass'):'✗ '+t('Factory.fail')}</strong>
      </output>
      <Button variant="outline" disabled={!valid} onClick={()=>apply(rule)}>{t('Factory.use')}</Button>
    </div>
  </details>;
}
