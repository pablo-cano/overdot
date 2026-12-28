import {useTranslations} from 'next-intl';
import {comparePlans,type Blueprint} from '@overdot/core';

export function Changes({base,draft,revision}:{base:Blueprint;draft:Blueprint;revision:number}){
  const t=useTranslations();
  const changes=comparePlans(base,draft);
  const fields={
    name:t('Blueprint.name'),description:t('Blueprint.description'),cap:t('Blueprint.cap'),quorum:t('Team.quorum'),
    format:t('Blueprint.format'),topic:t('Blueprint.example'),parameters:t('StudioPlan.inputs'),steps:t('Blueprint.steps'),
    role:t('Blueprint.role'),prompt:t('Tasks.objective'),review:t('Blueprint.review'),source:t('Fields.source'),
    independent:t('Blueprint.independent'),manual:t('Blueprint.manual'),alternative:t('Reliability.alternative'),
    condition:t('Branch.condition'),when:t('Flow.when'),otherwise:t('Flow.otherwise'),expect:t('CaseBook.expected'),skill:t('Learn.skill'),
  };
  return <details data-changes="" className="min-w-0 rounded-xl border p-3">
    <summary className="cursor-pointer font-semibold">{t('Factory.diff')} · v{revision} · {changes.length||t('Factory.same')}</summary>
    {changes.some(c=>c.risk)&&<p className="my-3 rounded-lg bg-amber-500/15 p-3">{t('Factory.risk')}</p>}
    {changes.map(c=><div key={c.index+c.key} className="mt-3 grid min-w-0 gap-2 sm:grid-cols-2">
      <strong className="sm:col-span-2">{c.index>=0?t('Flow.step',{number:c.index+1})+' · ':''}{fields[c.key]}</strong>
      {(['before','after'] as const).map(k=><div key={k} className={k==='before'?'rounded-lg bg-muted p-3':'rounded-lg bg-teal-500/10 p-3'}>
        <span className="text-xs">{t(`Factory.${k}`)}</span>
        <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all">{c[k]}</pre>
      </div>)}
    </div>)}
  </details>;
}
