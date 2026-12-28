'use client';
import {createContext,useContext,useEffect,useState} from 'react';
import {useLocale,useTranslations} from 'next-intl';
import {countWords,localeSchema,reviewValues} from '@overdot/core';
import {Invoice,type Destinations} from './invoice';
import {Button} from '../ui/button';
import {Textarea} from '../ui/fields';
import {useWorkspaceSession} from '../workspace-session';
import {rehearse} from '../factory/brief';
import {useDotView} from '../dot/view';

export const PrepareMessage=createContext<(text:string)=>boolean>(()=>false);

export function FirstGoal({storage,close,projects}:{projects:Destinations;storage:string;close:()=>void}){
  const t=useTranslations();
  const factory=useTranslations('Factory');
  const locale=localeSchema.parse(useLocale());
  const view=useDotView();
  const {drafts}=useWorkspaceSession();
  const prepare=useContext(PrepareMessage);
  const [result,tryValue]=useState(79);
  const [review,show]=useState(false);
  const [goal,choose]=useState('');
  const [text,write]=useState(t('StartHere.question'));
  const [invoice,edit]=useState('INV-17 · 2026-12-01\nEUR: 121.00');
  const choices=[
    ['ask',t('StartHere.ask'),'','StartHere.prepare'],
    ['documents',t('Blueprint.documents'),'/workspace/projects','Blueprint.documentsPrompt'],
    ['factory',t('Factory.tryIt'),'/workspace/factory','Factory.intro'],
    ['tasks',t('Welcome.tasks'),'/workspace/automations','Welcome.tasksText'],
    ['report',t('StartHere.report'),'/workspace/store#blueprints','Blueprint.periodicPrompt'],
    ['files',t('Welcome.files'),'/workspace/projects','Welcome.filesText'],
    ['team',t('Welcome.chat'),'/workspace/agents','Welcome.chatText'],
    ['examples',t('StartHere.explore'),'/workspace/atlas','Lab.intro'],
  ] as const;
  const item=choices.find(([id])=>id===goal);
  useEffect(()=>{try{choose(localStorage.getItem(storage)??'');}catch{}},[storage]);
  function select(id:string){
    choose(id);
    try{localStorage.setItem(storage,id);}catch{}
  }
  const field=reviewValues(invoice,[{label:'EUR',kind:'amount',column:1,minimum:'',checked:false,correction:''}],false)[0]!;
  if(review)return <Invoice source={invoice} projects={projects} close={close} back={()=>show(false)}/>;
  return <section className="grid min-w-0 grid-cols-1 gap-3 text-left text-sm">
    <label>{t('StartHere.choose')}
      <select className="mt-1 block w-full min-w-0 rounded-lg border bg-background p-2" value={goal} onChange={e=>select(e.target.value)}>
        <option value="">—</option>
        {choices.map(([id,label])=><option key={id} value={id}>{label}</option>)}
      </select>
    </label>
    {item&&<>
      <p>{t(item[3])}</p>
      {goal==='factory'&&<div className="grid gap-2 rounded-xl border bg-sidebar p-3">
        <code>100 + 21 → {result}</code>
        <div className="flex gap-2">
          {[79,121].map(n=><Button variant={n===result?'default':'outline'} aria-pressed={n===result} key={n} onClick={()=>tryValue(n)}>{n}</Button>)}
        </div>
        <output>{rehearse(factory,'software',factory('tax'),factory('taxGoal'),'121',String(result)).route==='primary'?t('Factory.proof'):t('Factory.fix')}</output>
      </div>}
      {(goal==='documents'||goal==='ask')&&<div className="grid gap-1 rounded-xl bg-sidebar p-3">
        <label>{t('Welcome.demo')}
          <Textarea maxLength={500} value={goal==='ask'?text:invoice} onChange={e=>goal==='ask'?write(e.target.value):edit(e.target.value)}/>
        </label>
        <output aria-live="polite">{goal==='ask'?t('StartHere.words')+' · '+countWords(text,locale):
          field.issue?t(`Fields.${field.issue}`):t('Fields.extracted')+' · '+field.value+' EUR'}</output>
      </div>}
      <div className="flex flex-wrap gap-2">
        <Button disabled={goal==='ask'&&!text.trim()} onClick={()=>{
          if(goal==='documents')return show(true);
          if(goal==='ask'&&!prepare(text))return;
          if(goal==='factory')drafts.set('first:tax',String(result));
          close();
          if(item[2])view.open(item[2]);
        }}>{t('StartHere.open')}</Button>
        <Button variant="ghost" onClick={()=>{select('');tryValue(79);write(t('StartHere.question'));edit('INV-17 · 2026-12-01\nEUR: 121.00');}}>{t('StartHere.reset')}</Button>
      </div>
    </>}
  </section>;
}
