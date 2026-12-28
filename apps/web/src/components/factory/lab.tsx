'use client';
import {lockedCopy} from '../local-draft';
import {useEffect,useRef,useState} from 'react';
import {useWorkspaceSession} from '../workspace-session';
import {useTranslations} from 'next-intl';
import {FlaskConical} from 'lucide-react';
import {scenarioFile,caseBytes,inspectRoute,starterCases,type Blueprint,type Scenario} from '@overdot/core';
import {Button} from '../ui/button';
import {Textarea} from '../ui/fields';

export function RouteLab({draft,index,predecessor,storage,identity,report}:{report:(key:string,summary:string)=>void;storage?:string;identity:string;draft:Blueprint;index:number;predecessor:string}){
  const t=useTranslations();
  const step=draft.steps[index]!;
  const prior=draft.steps[index-1]!;
  const {editors:drafts,scope}=useWorkspaceSession();
  const legacy=scope.endsWith(':personal')?storage:undefined;
  storage=storage?storage+':'+scope:undefined;
  const [conflict,mismatch]=useState(false);
  const token='cases:'+identity;
  const [resume]=useState(()=>drafts.get(token) as {cases:Scenario[];accepted:string;baseline?:{key:string;data:string|null}}|undefined);
  const baseline=useRef(resume?.baseline);
  const [accepted,accept]=useState(resume?.accepted??predecessor);
  const changed=accepted!==predecessor;
  const [cases,replace]=useState<Scenario[]>(()=>resume?.cases??starterCases(step));
  const [invalid,warn]=useState(false);
  const [reading,busy]=useState(false);
  const file={version:1,cases};
  const [edited,edit]=useState(!!resume);
  const [stored,remember]=useState('');
  function set(next:Scenario[]){
    replace(next);
    edit(true);
  }
  useEffect(()=>{
    if(!storage||changed)return;
    try{
      const current=localStorage.getItem(storage);
      if(baseline.current?.key===storage&&edited){
        if(baseline.current.data!==current)mismatch(true);
        return;
      }
      baseline.current={key:storage,data:current};
      if(edited)return;
      const data=current??(legacy?localStorage.getItem(legacy):null);
      if(!data)return;
      if(new Blob([data]).size>caseBytes)throw new Error();
      const saved=scenarioFile.parse(JSON.parse(data));
      replace(saved.cases);
      remember(storage);
    }catch{warn(true);}
  },[storage,legacy,edited,changed]);
  useEffect(()=>{
    if(!storage)return;
    const listen=(e:StorageEvent)=>{if(e.key===storage||e.key===null)mismatch(true);};
    window.addEventListener('storage',listen);
    return ()=>window.removeEventListener('storage',listen);
  },[storage]);
  const dirty=edited;
  useEffect(()=>{
    if(dirty)drafts.set(token,{cases,accepted,baseline:baseline.current});
    else drafts.delete(token);
  },[drafts,token,dirty,cases,accepted,storage]);
  useEffect(()=>{
    if(!dirty)return;
    function leave(e:BeforeUnloadEvent){e.preventDefault();e.returnValue=true;}
    window.addEventListener('beforeunload',leave);
    return ()=>window.removeEventListener('beforeunload',leave);
  },[dirty]);
  async function persist(remove=false){
    const key=storage;
    if(!key||changed)return;
    try{
      await lockedCopy(key,()=>{
      const storage=key;
      if(baseline.current?.key!==storage||baseline.current.data!==localStorage.getItem(storage))return mismatch(true);
      if(remove){
        if(!confirm(t('Factory.clearCases')+'?'))return;
        localStorage.removeItem(storage);
        if(legacy)localStorage.removeItem(legacy);
        remember('');
        edit(true);
      }else{
        const data=JSON.stringify(scenarioFile.parse(file));
        if(new Blob([data]).size>caseBytes)throw new Error();
        localStorage.setItem(storage,data);
        remember(storage);
        edit(false);
      }
      baseline.current={key:storage,data:localStorage.getItem(storage)};
      mismatch(false);
      warn(false);
      });
    }catch{warn(true);}
  }
  function download(){
    const blob=new Blob([JSON.stringify(file,null,2)],{type:'application/json'});
    if(blob.size>caseBytes||!scenarioFile.safeParse(file).success)return warn(true);
    const link=document.createElement('a');
    link.download='overdot-tests-'+(index+1)+'.json';
    link.href=URL.createObjectURL(blob);
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  }
  const outcomes=cases.map(c=>c.reply.trim()?inspectRoute(step,c.reply,prior):null);
  const hits=cases.filter((c,i)=>outcomes[i]===c.expected).length;
  const summary=!conflict&&storage&&storage===stored&&!changed&&!dirty&&JSON.stringify(cases)!==JSON.stringify(starterCases(step))
    ?hits+'/'+cases.length:'—';
  useEffect(()=>report(identity,summary),[identity,summary,report]);
  const labels={primary:t('Factory.normal'),otherwise:t('Factory.alternate'),blocked:t('Factory.blocked'),stopped:t('Flow.stopped')};
  function update(n:number,patch:Partial<Scenario>){
    set(cases.map((c,i)=>i===n?{...c,...patch}:c));
  }
  return <section tabIndex={-1} data-lab={index} data-unsaved={dirty?identity:undefined} className="grid min-w-0 gap-3 rounded-xl border bg-card p-4">
    <div className="flex flex-wrap items-center gap-2">
      <FlaskConical size={18}/><h4 className="me-auto font-semibold">{t('Factory.lab')} · {index} → {index+1}</h4>
      <output aria-live="polite" className="font-medium tabular-nums">{t(dirty?'Factory.unsavedCases':stored&&stored===storage?'Factory.storedCases':stored?'Factory.unsavedCases':'Factory.examples')} · {t('Factory.cases')} · {changed?'—':hits}/{cases.length}</output>
    </div>
    {changed&&<div role="status" className="rounded-lg bg-amber-500/15 p-3">{t('Factory.changedRoute')}
      <Button variant="outline" onClick={()=>accept(predecessor)}>{t('Factory.acceptRoute')}</Button></div>}
    <p className="text-xs text-muted-foreground">{t('Factory.labHelp')}</p>
    <div className="flex gap-1" aria-hidden>{cases.map((c,i)=><span key={i} className={'h-2 flex-1 rounded-full '+(changed||!outcomes[i]?'bg-muted':outcomes[i]===c.expected?'bg-teal-500':'bg-amber-500')}/>)}</div>
    {cases.map(({reply,expected},i)=>{
      const result=outcomes[i];
      return <div key={i} className="grid min-w-0 items-center gap-3 border-t pt-3 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_auto]">
        <label>{i+1} · {t('Branch.output')}<Textarea className="font-mono" maxLength={4000} value={reply} onChange={e=>update(i,{reply:e.target.value})}/></label>
        <label>{t('Factory.expected')}<select className="w-full rounded-lg border bg-background p-2" value={expected} onChange={e=>update(i,{expected:e.target.value as Scenario['expected']})}>
          {Object.entries(labels).map(([v,label])=><option key={v} value={v}>{label}</option>)}
        </select></label>
        <output>{t('Factory.observed')}<strong className="block">{result?(expected===result?'✓ ':'✗ ')+labels[result]:'—'}</strong></output>
        <Button variant="ghost" disabled={cases.length===1} onClick={()=>set(cases.filter((_,n)=>n!==i))}>{t('Fields.remove')}</Button>
      </div>;
    })}
    <Button className="justify-self-start" variant="outline" disabled={cases.length>=12} onClick={()=>set([...cases,{reply:'',expected:'primary'}])}>+ {t('Factory.addCase')}</Button>
    <p className="text-xs text-muted-foreground">{t('Factory.shareTests')}</p>
    <div className="flex min-w-0 flex-wrap items-end gap-3">
      <Button variant="outline" onClick={download} disabled={!scenarioFile.safeParse(file).success}>{t('Factory.exportTests')}</Button>
      <label className="inline-flex min-h-10 cursor-pointer items-center rounded-lg border px-4 font-semibold hover:bg-accent focus-within:ring-2 focus-within:ring-primary">{t('Factory.importTests')}
        <input type="file" className="sr-only" accept=".json" disabled={reading} onChange={async e=>{
          const selected=e.target.files?.[0];
          e.target.value='';
          if(!selected)return;
          warn(false);busy(true);
          try{
            if(selected.size>caseBytes)return warn(true);
            const incoming=scenarioFile.parse(JSON.parse(await selected.text()));
            if(confirm(t('Factory.replaceTests')))set(incoming.cases);
          }catch{warn(true);}finally{busy(false);}
        }}/>
      </label>
    </div>
    <p className="text-xs text-muted-foreground">{t('Factory.localHint')}</p>
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" disabled={!storage||changed||!scenarioFile.safeParse(file).success} onClick={()=>persist()}>{t('Factory.localCases')}</Button>
      {storage&&stored===storage&&<Button variant="ghost" disabled={changed} onClick={()=>persist(true)}>{t('Factory.clearCases')}</Button>}
    </div>
    {conflict&&<div role="alert">{t('Factory.conflict')} <Button type="button" variant="outline" onClick={()=>{
      if(!storage||!confirm(t('Factory.replaceDraft')))return;
      try{
        const data=localStorage.getItem(storage);
        replace(data?scenarioFile.parse(JSON.parse(data)).cases:starterCases(step));
        baseline.current={key:storage,data};edit(false);remember(data?storage:'');mismatch(false);
      }catch{warn(true);}
    }}>{t('Factory.restoreDraft')}</Button></div>}
    {invalid&&<p role="alert">{t('Factory.draftError')}</p>}
  </section>;
}
