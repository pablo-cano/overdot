'use client';

import {useEffect,useState} from 'react';
import {useLocale,useTranslations} from 'next-intl';
import {z} from 'zod';
import {Button} from './ui/button';
import {useWorkspaceSession} from './workspace-session';

const lifetime=7*86400000;
const entry=z.strictObject({time:z.int().positive(),value:z.string().max(128000)});

function read(key:string){
  const raw=localStorage.getItem(key);
  if(raw===null)return null;
  const item=entry.parse(JSON.parse(raw));
  if(item.time+lifetime>Date.now())return item;
  localStorage.removeItem(key);
  return null;
}

type Props={slot:string;value:string;restore:(value:string)=>boolean;disabled?:boolean};

export function LocalDraft(props:Props){
  const {scope}=useWorkspaceSession();
  const storage='overdot:draft:1:'+scope+':'+props.slot;
  return <DraftCopy key={storage} {...props} storage={storage}/>;
}

function DraftCopy({storage,value,restore,disabled}:Props&{storage:string}){
  const t=useTranslations();
  const locale=useLocale();
  const [copy,setCopy]=useState<z.infer<typeof entry>|null>(null);
  const [error,fail]=useState(false);
  useEffect(()=>{
    try{setCopy(read(storage));}catch{fail(true);}
  },[storage]);
  function save(remove=false){
    try{
      const item=remove?null:entry.parse({time:Date.now(),value});
      if(item)localStorage.setItem(storage,JSON.stringify(item));
      else localStorage.removeItem(storage);
      setCopy(item);
      fail(false);
    }catch{fail(true);}
  }
  function recover(){
    try{
      const item=read(storage);
      if(!item)throw Error();
      if(value&&item.value!==value&&!confirm(t('Factory.replaceDraft')))return;
      if(!restore(item.value))throw Error();
      setCopy(item);
      fail(false);
    }catch{fail(true);}
  }
  return <details data-local-draft="" className="min-w-0 text-start text-xs leading-5 text-muted-foreground">
    <summary className="cursor-pointer py-1 font-medium">{t('Factory.deviceDraft')}{copy?' · '+new Date(copy.time).toLocaleString(locale):''}</summary>
    <p>{t('Factory.draftHint')}</p>
    <div className="flex flex-wrap gap-2 py-2">
      <Button type="button" size="sm" variant="outline" disabled={disabled||!value||copy?.value===value} onClick={()=>save()}>{t('Common.save')}</Button>
      {copy&&<Button type="button" size="sm" variant="outline" disabled={disabled} onClick={recover}>{t('Factory.restoreDraft')}</Button>}
      {(copy||error)&&<Button type="button" size="sm" variant="ghost" onClick={()=>{if(confirm(t('Factory.clearCases')+'?'))save(true);}}>{t('Factory.clearCases')}</Button>}
    </div>
    {error&&<p role="alert">{t('Factory.draftError')}</p>}
  </details>;
}
