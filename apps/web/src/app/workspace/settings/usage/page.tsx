import { mayManage } from '@overdot/core';
import { deploymentPolicy } from '@overdot/core/config';
import { workspaceUsage } from '@overdot/db/workspace';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import { SystemSettings } from '@/components/system-settings';
import { getDatabase, requireWorkspace } from '@/server/context';

const metricKey={model_request:'modelRequest',input_tokens:'inputTokens',output_tokens:'outputTokens',cached_input_tokens:'cachedInputTokens',reasoning_tokens:'reasoningTokens',worker_ms:'workerMs',coding_ms:'codingMs',tool_admission:'toolAdmission',search_query:'searchQuery',source_fetch:'sourceFetch',artifact_received_bytes:'artifactReceivedBytes',artifact_removed_bytes:'artifactRemovedBytes',deliverable:'deliverable'} as const;
const qualityKey={reserved:'reserved',observed:'observed',provider_reported:'providerReported'} as const;
const capabilityKey={model_request:'modelRequest',search_query:'searchQuery',public_source:'publicSource',artifact_bytes:'artifactBytes',generated_document:'generatedDocument'} as const;

export default async function UsagePage({searchParams}:{searchParams:Promise<{days?:string}>}){
  const [{scope},{days='30'},t,format,locale]=await Promise.all([requireWorkspace(),searchParams,getTranslations('Usage'),getFormatter(),getLocale()]);
  if(!deploymentPolicy().commercial || !mayManage(scope) || !/^(?:7|30|90)$/u.test(days)) notFound();
  const usage=await workspaceUsage(getDatabase(),scope.ownerId,Number(days));
  return <SystemSettings active="usage" heading={t('heading')} intro={t('intro')} help="/docs/cloud">
    <div className="grid min-w-0 content-start gap-5">
      <nav aria-label={t('period')} className="flex flex-wrap gap-2">{([7, 30, 90] as const).map((range) => <Link key={range} href={`?days=${range}`} className="rounded-lg border border-border px-3 py-2 text-sm hover:bg-sidebar aria-[current=page]:bg-accent aria-[current=page]:font-semibold" aria-current={range === usage.days ? 'page' : undefined}>{t('days', { count: range })}</Link>)}</nav>
      <section className="grid gap-3" aria-labelledby="usage-totals">
        <h3 id="usage-totals" className="text-base font-semibold">{t('observations')}</h3>
        {usage.totals.length ? <dl className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">{usage.totals.map(({ metric, quality, total }) => <div key={`${metric}:${quality}`} className="grid min-w-0 content-start gap-2 rounded-xl border border-border bg-sidebar p-4">
          <dt className="text-sm text-muted-foreground">{t(`metrics.${metricKey[metric]}`)} <span className="block text-xs">{t(`quality.${qualityKey[quality]}`)}</span></dt><dd className="text-xl font-semibold tabular-nums [overflow-wrap:anywhere]">{new Intl.NumberFormat(locale).format(BigInt(total))}</dd>
        </div>)}</dl> : <p className="rounded-xl border border-border p-4 text-sm text-muted-foreground">{t('empty')}</p>}
      </section>
      <section className="grid gap-3 rounded-xl border border-border p-4" aria-labelledby="usage-allowances">
        <h3 id="usage-allowances" className="text-base font-semibold">{t('allowances')}</h3>
        {usage.limits.length ? <ul className="grid divide-y divide-border">{usage.limits.map(({ capability, allowance, used, endsAt }) => <li key={capability} className="py-2.5 text-sm">
          <p>{t(`capabilities.${capabilityKey[capability]}`)} · <bdi>{used} / {allowance}</bdi></p><p className="text-xs text-muted-foreground">{t('ends', { date: format.dateTime(new Date(endsAt), { dateStyle: 'medium', timeZone: 'UTC' }) })}</p>
        </li>)}</ul> : <p className="text-sm text-muted-foreground">{t('noAllowances')}</p>}
      </section>
    </div>
  </SystemSettings>;
}
