'use client';

import { useTranslations } from 'next-intl';
import { useEffect,useState } from 'react';

export function PwaConnection(){
  const t=useTranslations('Pwa');
  const [offline,setOffline]=useState(false);
  useEffect(()=>{
    const refresh=()=>setOffline(!navigator.onLine);
    refresh();
    window.addEventListener('online',refresh);window.addEventListener('offline',refresh);
    if(window.isSecureContext&&'serviceWorker' in navigator) void navigator.serviceWorker.register('/overdot-sw.js',{scope:'/',updateViaCache:'none'}).catch(()=>undefined);
    return ()=>{window.removeEventListener('online',refresh);window.removeEventListener('offline',refresh);};
  },[]);
  return offline?<div role="status" className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card px-4 py-2 text-center text-sm text-foreground">{t('reconnect')}</div>:null;
}
