'use client';

import {useState} from 'react';
import {useTranslations} from 'next-intl';
import {knowledgeFieldsSchema,resourceIdSchema,reviewValues,type ApiError} from '@overdot/core';
import {post} from '@/lib/http-client';
import {useDotView} from '../dot/view';
import {Button} from '../ui/button';
import {Input} from '../ui/fields';
import {ProjectEditor} from '../projects/project-editor';

export type Destinations={id:string;name:string}[];

export function Invoice({source,projects,close,back}:{source:string;projects:Destinations;close:()=>void;back:()=>void}){
  const t=useTranslations();
  const view=useDotView();
  const [project,select]=useState(projects[0]?.id??'');
  const [created,add]=useState<Destinations>([]);
  const [amount,edit]=useState('');
  const [checked,check]=useState(false);
  const [pending,wait]=useState(false);
  const [error,fail]=useState<ApiError>();
  const row=reviewValues(source,[{label:'EUR',kind:'amount',column:1,minimum:'',checked,correction:amount}],false)[0]!;
  const date=source.match(/\b\d{4}-\d{2}-\d{2}\b/u)?.[0];
  const valid=!/[$£¥]|\b(?:USD|GBP|JPY|CAD|CHF|AUD|KRW|CNY)\b/iu.test(source)&&!row.issue&&/^\d{1,12}([.,]\d{1,2})?$/u.test(row.value)&&row.matches===1;
  const title=t('Factory.invoice');
  const body=source+'\n\n'+t('Fields.validated')+' · '+row.value+' EUR';
  async function save(){
    const data=knowledgeFieldsSchema.safeParse({kind:'document',title,body,source:t('StartHere.work')});
    if(!data.success||!project||!valid||!checked||pending)return fail('invalid');
    wait(true);
    const result=await post('/api/projects/'+project+'/knowledge',data.data,resourceIdSchema);
    wait(false);
    if('error' in result)return fail(result.error);
    close();
    view.open('/workspace/projects/'+project+'/knowledge/'+result.data.id);
  }
  return <section data-first-invoice="" className="grid min-w-0 grid-cols-1 gap-3 text-start text-sm">
    <strong>{title}</strong>
    <pre className="whitespace-pre-wrap rounded-xl bg-sidebar p-3 [overflow-wrap:anywhere]">{source}</pre>
    {date&&<p>{t('Fields.date')} · {date}</p>}
    <label>{t('Fields.correction')} · EUR
      <Input inputMode="decimal" maxLength={16} placeholder={row.value} value={amount} onChange={e=>{edit(e.target.value);check(false);}}/>
    </label>
    <output aria-live="polite">{valid?t(checked?'Fields.validated':'Fields.extracted')+' · '+row.value+' EUR':t('StartHere.amount')}</output>
    <label><input type="checkbox" checked={checked} disabled={!valid} onChange={e=>check(e.target.checked)}/> {t('Fields.check')}</label>
    {valid&&checked&&<>
      <label>{t('Projects.headline')}
        <select className="block w-full rounded-lg border bg-background p-2" value={project} onChange={e=>select(e.target.value)}>
          <option value="">{t('Projects.new')}</option>
          {[...created,...projects].map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      {!project?<ProjectEditor onCreated={(id,name)=>{add([...created,{id,name}]);select(id);}}/>:
        <Button type="button" disabled={pending} onClick={save}>{t('StartHere.saveNote')}</Button>}
      <a className="underline" download="overdot.txt" href={'data:text/plain;charset=utf-8,'+encodeURIComponent(body.replace(/\p{Cs}/gu,"\uFFFD"))}>{t('StartHere.download')}</a>
    </>}
    {error&&<p role="alert">{t(`Errors.${error}`)}</p>}
    <Button type="button" disabled={pending} variant="outline" onClick={back}>{t('SetupGuide.back')}</Button>
  </section>;
}
