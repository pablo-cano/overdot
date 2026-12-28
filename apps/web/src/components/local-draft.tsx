'use client';

import {useEffect,useState} from 'react';
import {useLocale,useTranslations} from 'next-intl';
import {z} from 'zod';
import {Button} from './ui/button';
import {useWorkspaceSession} from './workspace-session';

const lifetime=7*86400000;
const entry=z.strictObject({time:z.int().positive(),value:z.string().max(128000)});

export async function lockedCopy(key:string,work:()=>void){
  if(navigator.locks)await navigator.locks.request(key,work);
  else work();
}

function read(key:string){
  const raw=localStorage.getItem(key);
  if(raw===null)return null;
  const item=entry.parse(JSON.parse(raw));
  if(item.time+lifetime>Date.now())return item;
  localStorage.removeItem(key);
  return null;
}

type Props={slot:string;value:string;restore:(value:string)=>boolean;canSave?:boolean;disabled?:boolean};

export function LocalDraft(props:Props){
  const {scope}=useWorkspaceSession();
  const storage='overdot:draft:1:'+scope+':'+props.slot;
  return <DraftCopy key={storage} {...props} storage={storage}/>;
}

function DraftCopy({storage,value,restore,disabled,canSave=true}:Props&{storage:string}){
  const t=useTranslations();
  const locale=useLocale();
  const [copy,setCopy]=useState<z.infer<typeof entry>|null>(null);
  const [conflict,mismatch]=useState(false);
  const [error,fail]=useState(false);
  useEffect(()=>{
    try{setCopy(read(storage));}catch{fail(true);}
    function changed(e:StorageEvent){if(e.key===storage||e.key===null)mismatch(true);}
    window.addEventListener('storage',changed);
    return ()=>window.removeEventListener('storage',changed);
  },[storage]);
  async function save(remove=false){
    try{
      await lockedCopy(storage,()=>{
      if(JSON.stringify(read(storage))!==JSON.stringify(copy))return mismatch(true);
      const item=remove?null:entry.parse({time:Date.now(),value});
      if(item)localStorage.setItem(storage,JSON.stringify(item));
      else localStorage.removeItem(storage);
      setCopy(item);
      mismatch(false);
      fail(false);
      });
    }catch{fail(true);}
  }
  function recover(){
    try{
      const item=read(storage);
      if(!item){setCopy(null);mismatch(false);return;}
      if(value&&item.value!==value&&!confirm(t('Factory.replaceDraft')))return;
      if(!restore(item.value))throw Error();
      mismatch(false);
      setCopy(item);
      fail(false);
    }catch{fail(true);}
  }
  return <details data-local-draft="" className="min-w-0 text-start text-xs leading-5 text-muted-foreground">
    <summary className="cursor-pointer py-2 font-medium [overflow-wrap:anywhere]" aria-live="polite">{conflict||error?'⚠ ':''}{t('Factory.deviceDraft')}{copy?' · '+new Date(copy.time).toLocaleString(locale):''}</summary>
    <p>{t('Factory.draftHint')}</p>
    <div className="flex flex-wrap gap-2 py-2 [&_button]:h-auto [&_button]:min-h-10 [&_button]:max-w-full [&_button]:whitespace-normal">
      <Button type="button" size="sm" variant="outline" disabled={!canSave||disabled||!value||copy?.value===value} onClick={()=>save()}>{t('Common.save')}</Button>
      {(copy||conflict)&&<Button type="button" size="sm" variant="outline" disabled={disabled} onClick={recover}>{t('Factory.restoreDraft')}</Button>}
      {copy&&<Button type="button" size="sm" variant="ghost" onClick={()=>{if(confirm(t('Factory.clearCases')+'?'))save(true);}}>{t('Factory.clearCases')}</Button>}
    </div>
    {conflict&&<p role="alert">{t('Factory.conflict')}</p>}
    {(error||conflict)&&<a download="overdot-draft.txt" className="underline" href={'data:text/plain;charset=utf-8,'+encodeURIComponent(value.replace(/\p{Cs}/gu,"\uFFFD"))}>{t('Factory.exportDraft')}</a>}
    {error&&<p role="alert">{t('Factory.draftError')}</p>}
  </details>;
}
