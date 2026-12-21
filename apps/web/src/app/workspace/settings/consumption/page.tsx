import { idSchema, mayManage } from '@overdot/core';
import { deploymentPolicy } from '@overdot/core/config';
import { BudgetPanel } from '@/components/budget-panel';
import { budgets,consumption } from '@overdot/db/workspace';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getFormatter, getTranslations } from 'next-intl/server';
import { SystemSettings } from '@/components/system-settings';
import { Choice } from '@/components/ui/choice';
import { Button } from '@/components/ui/button';
import { getDatabase, requireWorkspace } from '@/server/context';

type Query = { days?: string; agent?: string; system?: string };
const metrics = ['inputTokens','outputTokens','cachedInputTokens','reasoningTokens'] as const;

export default async function ConsumptionPage({ searchParams }: { searchParams: Promise<Query> }) {
  const [{ scope, operator, invalidSelection }, query, t, fmt] = await Promise.all([
    requireWorkspace(), searchParams, getTranslations(), getFormatter(),
  ]);
  const { agent = 'all', system = '0', days = '30' } = query;
  const installation = system === '1';
  const allowed = operator && scope.role === 'personal';
  if (!mayManage(scope) || invalidSelection || deploymentPolicy().commercial ||
      !['0','1'].includes(system) || !['7','30','90'].includes(days) ||
      (installation && (!allowed || agent !== 'all')) || (agent !== 'all' && !idSchema.safeParse(agent).success)) notFound();
  const data = await consumption(getDatabase(), days === '7' ? 7 : days === '90' ? 90 : 30,
    installation ? { installation: true } : { owner: scope.ownerId });
  const people = new Map(data.flatMap(r => r.id ? [[r.id, r.name ?? t('Agents.defaultName')] as const] : []));
  const rows = agent === 'all' ? data : data.filter(row => row.id === agent);
  const sum = (key: typeof metrics[number] | 'requests' | 'missing' | 'aggregates' | 'records' | 'calls') =>
    rows.some(r => r[key] !== null) ? fmt.number(rows.reduce((total,row) => total+(row[key] ?? 0),0)) : '—';
  return <SystemSettings active="usage" heading={t('Consumption.title')} intro={t('Usage.intro')} help="/docs/consumption">
    <section data-consumption="" className="grid min-w-0 gap-4 text-sm">
      {allowed && <nav className="flex flex-wrap gap-2">
        {(['workspace','system'] as const).map((label,i)=><Link key={label} href={'?days='+days+'&system='+i}
          aria-current={system===String(i)?'page':undefined} className="rounded-full border px-4 py-2 aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground">
          {t(`Consumption.${label}`)}
        </Link>)}
      </nav>}
      <form className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="system" value={system}/>
        <div className="grid min-w-0 gap-1">
          <label htmlFor="days">{t('Usage.period')}</label>
          <Choice id="days" name="days" key={days} defaultValue={days}
            items={[7,30,90].map(count=>({value:String(count),label:t('Usage.days',{count})}))}/>
        </div>
        {!installation && <div className="grid min-w-0 max-w-60 gap-1">
          <label htmlFor="agent">{t('Consumption.agent')}</label>
          <Choice id="agent" name="agent" key={agent} defaultValue={agent} items={[
            {value:'all',label:t('Consumption.all')}, ...Array.from(people,([value,label])=>({value,label})),
          ]}/>
        </div>}
        <Button type="submit">{t('Consumption.apply')}</Button>
      </form>
      {!rows.length ? <p>{t('Usage.empty')}</p> : <>
        <dl className="grid min-w-0 gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {(['requests','calls',...metrics,'records','aggregates','missing'] as const).map(key=><div key={key} className="rounded-xl border p-4">
            <dt className="text-muted-foreground">{key==='requests'?t('Playback.requests'):key==='records'||key==='calls'||key==='missing'||key==='aggregates'?t(`Intervals.${key}`):t(`Usage.metrics.${key}`)}</dt>
            <dd data-metric={key} className="mt-1 text-xl font-medium tabular-nums">{sum(key)}</dd>
          </div>)}
        </dl>
        <p data-coverage="">{rows.some(row=>row.requests!==row.records)?t('Intervals.unknown'):t('Intervals.complete',{n:rows.reduce((n,r)=>n+r.records-r.missing,0),total:rows.reduce((n,r)=>n+r.records,0)})}</p>
        <p className="text-muted-foreground">{t('Consumption.note')} {t('Intervals.note')}</p>
        {!installation && <ul className="divide-y rounded-xl border">
          {rows.map((r,i)=><li className="grid gap-1 p-4 [overflow-wrap:anywhere]" key={i}>
            <strong>{people.get(r.id!)} · {r.provider==='deterministic'?t('Agents.deterministic'):[r.provider,r.model].filter(Boolean).join(' · ')}</strong>
            <span>{t('Playback.requests')} · {fmt.number(r.requests)}</span>
            <span>{r.requests!==r.records?t('Intervals.unknown'):t('Intervals.complete',{n:r.records-r.missing,total:r.records})} · {t('Intervals.aggregates')} {r.aggregates}</span>
            <div className="flex flex-wrap gap-x-4 text-muted-foreground">
              {metrics.map(key=><span key={key}>{t(`Usage.metrics.${key}`)} · {r[key]===null?'—':fmt.number(r[key])}</span>)}
            </div>
          </li>)}
        </ul>}
      </>}
      {!installation&&<BudgetPanel rows={await budgets(getDatabase(),scope.ownerId,scope.actorId)??[]}/>}
    </section>
  </SystemSettings>;
}
