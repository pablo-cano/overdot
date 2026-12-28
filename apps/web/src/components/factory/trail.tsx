import {useTranslations} from 'next-intl';
import type {blueprintView} from '@overdot/db/workspace';
import type {Blueprint} from '@overdot/core';

type Run=Awaited<ReturnType<typeof blueprintView>>['runs'][number];
export function Trail({run,steps}:{run:Run;steps:Blueprint['steps']}){
  const t=useTranslations();
  return <details className="w-full rounded-xl border bg-card p-3" data-trail="">
    <summary className="cursor-pointer font-medium">{t('Factory.trail')} · {t('Playback.requests')} {run.requests}/{run.cap}
      {run.held&&' · '+t('Factory.held')}{run.blocked&&' · '+t('Team.blocked')}
    </summary>
    <ol className="mt-3 grid gap-2">
      {run.trail.map((row,i)=><li className="border-l-2 border-primary ps-3" key={i}>
        <a className="underline" href={'/workspace/tasks/'+row.task}>{row.step} · {steps[row.step-1]?.role}</a>
        <span className="block text-xs">{row.result==='failed'?t('Flow.failed'):t(`Factory.${row.result}`)}
          {row.branch==='primary'?' · '+t('Factory.normal'):row.branch==='otherwise'?' · '+t('Factory.alternate'):''}
        </span>
      </li>)}
    </ol>
    {run.status==='waiting'&&<span className="mt-3 inline-block">
      {t('Flow.waiting')} · {steps[run.position+1]?.role}
    </span>}
  </details>;
}
