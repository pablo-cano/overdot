'use client';
import {useNow,useTranslations} from 'next-intl';
import {progressSignal,type TaskSnapshot} from '@overdot/core';

export function ProgressWarning({task}:{task:TaskSnapshot}){
  const now=useNow({updateInterval:['running','waiting_dependencies'].includes(task.state)?30000:undefined});
  const signal=progressSignal(task,now.getTime());
  const t=useTranslations('Monitor');
  return signal?<p role="status" className="rounded-lg border p-2 text-sm">{t(signal)}</p>:null;
}
