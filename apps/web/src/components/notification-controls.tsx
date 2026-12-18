'use client';

import { noticeKinds,noticesSchema,type NoticeSettings } from '@overdot/core';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { type FormEvent,useEffect,useState,useSyncExternalStore } from 'react';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/fields';
import { post } from '@/lib/http-client';

const deviceKey=(actor:string)=>`overdot:device-alerts:${actor}`;
const supported=()=>window.isSecureContext&&'serviceWorker' in navigator&&'Notification' in window;
const readyWorker=async()=>await navigator.serviceWorker.getRegistration('/');
const initialDevice=()=> 'disabled' as const;
const deviceChange='overdot-device-alert-change';
function subscribe(notify:()=>void){
  window.addEventListener(deviceChange,notify);window.addEventListener('storage',notify);window.addEventListener('focus',notify);
  return()=>{window.removeEventListener(deviceChange,notify);window.removeEventListener('storage',notify);window.removeEventListener('focus',notify);};
}
function deviceStatus(actor:string){
  if(!supported())return 'unsupported';
  if(Notification.permission==='denied')return 'denied';
  try {return Notification.permission==='granted'&&localStorage.getItem(deviceKey(actor))==='1'?'enabled':'disabled';}
  catch {return 'unsupported';}
}

export function NotificationControls({initial,actor}:{initial:NoticeSettings;actor:string}){
  const t=useTranslations('Notices'),common=useTranslations('Common'),router=useRouter();
  const [values,setValues]=useState(initial),[status,setStatus]=useState<'saved'|'unable'>(),[busy,setBusy]=useState(false);
  const currentDevice=useSyncExternalStore(subscribe,()=>deviceStatus(actor),initialDevice);
  const [deviceError,setDeviceError]=useState(false);
  const device=deviceError?'unsupported':currentDevice;
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setBusy(true);setStatus(undefined);
    const result=await post('/api/notifications',values,z.strictObject({saved:z.literal(true)}));
    setStatus('error' in result?'unable':'saved');setBusy(false);
    if(!('error' in result)){window.dispatchEvent(new Event(deviceChange));router.refresh();}
  }
  async function toggle(){
    try{
      if(device==='enabled'){localStorage.removeItem(deviceKey(actor));return;}
      if(!supported()||!(await readyWorker())?.active){setDeviceError(true);return;}
      if(await Notification.requestPermission()==='granted')localStorage.setItem(deviceKey(actor),'1');
    }catch{setDeviceError(true);}
    finally{window.dispatchEvent(new Event(deviceChange));}
  }
  return <section className="space-y-4 rounded-xl border border-border bg-card p-5 sm:p-6" aria-labelledby="notice-options">
    <h2 id="notice-options" className="text-xl font-semibold">{t('preferences')}</h2>
    <form className="grid gap-3" onSubmit={save}>
      {noticeKinds.map((kind)=><div key={kind} className="flex items-center gap-2"><Checkbox id={`notice-${kind}`} checked={values[kind]} onCheckedChange={(checked)=>setValues((prior)=>({...prior,[kind]:checked===true}))}/><Label htmlFor={`notice-${kind}`}>{t(`kind.${kind}`)}</Label></div>)}
      <Button className="w-fit" type="submit" disabled={busy}>{common('save')}</Button>
      {status&&<p role="status" className="text-sm text-muted-foreground">{t(status)}</p>}
    </form>
    <div className="space-y-2 border-t border-border pt-3"><h3 className="font-medium">{t('device')}</h3><p className="text-sm text-muted-foreground">{t('deviceHint')}</p>
      {device==='denied'||device==='unsupported'?<p role="status" className="text-sm">{t(device)}</p>:<Button type="button" variant="outline" onClick={()=>void toggle()}>{t(device==='enabled'?'disableDevice':'enableDevice')}</Button>}
    </div>
  </section>;
}

export function WorkspaceAlerts({actor,workspace}:{actor:string;workspace:string}){
  const t=useTranslations('Notices');
  const prompt=t('generic');
  useEffect(()=>{
    if(!supported())return;
    const stop=new AbortController();let initial=true,inFlight=false,previous=new Set<string>();
    async function check(){
      if(inFlight||stop.signal.aborted||deviceStatus(actor)!=='enabled')return;
      if(document.visibilityState!=='visible')return;
      inFlight=true;
      try {
        const response=await fetch('/api/notifications',{cache:'no-store',signal:stop.signal,headers:{'x-overdot-workspace':workspace}});
        if(!response.ok||stop.signal.aborted)return;
        const notices=noticesSchema.parse(await response.json()), ids=new Set(notices.map(({id})=>id));
        const changed=!initial&&[...ids].some((id)=>!previous.has(id));initial=false;previous=ids;
        if(changed&&!stop.signal.aborted&&deviceStatus(actor)==='enabled'){
          const installed=await readyWorker();
          if(stop.signal.aborted||deviceStatus(actor)!=='enabled')return;
          await installed?.showNotification('Overdot',{body:prompt,tag:'overdot-workspace-activity',icon:'/overdot-192.png'});
        }
      }catch{}finally{inFlight=false;}
    }
    function refresh(){initial=true;void check();}
    window.addEventListener(deviceChange,refresh);
    document.addEventListener('visibilitychange',check);
    const timer=window.setInterval(check,15000);
    void check();
    return()=>{stop.abort();window.clearInterval(timer);window.removeEventListener(deviceChange,refresh);document.removeEventListener('visibilitychange',check);};
  },[actor,workspace,prompt]);
  return null;
}
