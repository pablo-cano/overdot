import { generationProviderSchema, generationProviders, readinessServices, type GenerationProvider, type ReadinessObservation, type ReadinessService } from '@overdot/core';
import { deploymentPolicy } from '@overdot/core/config';
import { currentServiceObservations, modelControl, platformRepository } from '@overdot/db/workspace';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getFormatter, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card';
import { getDatabase, requireWorkspace } from '@/server/context';

const openAIPaths = ['text', 'image', 'transcription', 'realtime', 'tools', 'structured', 'collaboration', 'pi', 'nativeSearch'] as const;
type ProviderStatus = Awaited<ReturnType<ReturnType<typeof modelControl>['providerStatuses']>>[number];
const generationService = (service: ReadinessService): service is GenerationProvider => generationProviderSchema.safeParse(service).success;

function providerPrerequisite(provider: ProviderStatus | undefined, credential: ReadinessObservation['credential'] | undefined) {
  if (credential === 'missing') return 'mountCredential';
  if (credential !== 'present') return 'observeWorker';
  if (provider?.connection !== 'ready') return 'checkCatalog';
  if (!provider.enabledModels) return 'enableModel';
  if (!provider.grantedModels) return 'grantAccount';
  if (!provider.enabled) return 'enablePolicy';
  return 'confirmTrial';
}
const setup: Partial<Record<ReadinessService, readonly string[]>> = {
  openai: ['compose.community-openai.yaml', 'OVERDOT_OPENAI_PRIVATE_KEY_FILE'],
  anthropic: ['compose.providers.yaml', 'OVERDOT_PROVIDER_SECRETS_DIRECTORY', 'anthropic.key'],
  google: ['compose.providers.yaml', 'OVERDOT_PROVIDER_SECRETS_DIRECTORY', 'google.key'],
  openrouter: ['compose.providers.yaml', 'OVERDOT_PROVIDER_SECRETS_DIRECTORY', 'openrouter.key'],
  xai: ['compose.providers.yaml', 'OVERDOT_PROVIDER_SECRETS_DIRECTORY', 'xai.key'],
  brave: ['compose.search.yaml', 'OVERDOT_BRAVE_PRIVATE_KEY_FILE', 'OVERDOT_ENABLE_WEB_RESEARCH=1', 'OVERDOT_SEARCH_PROVIDER=brave'],
  github: ['compose.github.yaml', 'OVERDOT_GITHUB_APP_ID', 'OVERDOT_GITHUB_PRIVATE_KEY_FILE'],
  postgresql: ['OVERDOT_MIGRATION_DATABASE_URL', 'OVERDOT_DATABASE_URL', 'OVERDOT_DATABASE_POOL_MODE=transaction'],
  transcription: ['OVERDOT_ENABLE_TRANSCRIPTION=1', 'OVERDOT_TRANSCRIPTION_WORKSPACES'],
  realtime: ['compose.realtime.yaml', 'OVERDOT_REALTIME_WORKSPACES', 'OVERDOT_REALTIME_MODELS'],
};

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div><dt className="font-medium">{label}</dt><dd className="text-muted-foreground">{children}</dd></div>;
}

export default async function ReadinessPage() {
  const { user, operator } = await requireWorkspace(), db = getDatabase(), { commercial } = deploymentPolicy();
  const platform = commercial ? await platformRepository(db, user.id).role() : undefined;
  if (commercial ? !platform : !operator) notFound();
  const [values, views, t, admin, format] = await Promise.all([
    currentServiceObservations(db), modelControl(db).providerStatuses(), getTranslations('Readiness'), getTranslations('Admin'), getFormatter(),
  ]);
  const modelBase = commercial ? '/workspace/platform/models' : '/workspace/admin';
  const links: Partial<Record<ReadinessService, string>> = {
    ...(platform === 'observer' ? {} : Object.fromEntries(generationProviders.map((id) => [id, `${modelBase}?provider=${id}`]))),
    ...(!commercial ? { github: '/workspace/admin/github', execution: '/workspace/coding' } : { stripe: '/workspace/platform?view=subscriptions' }),
    mcp: '/workspace/integrations', notifications: '/workspace/notifications',
  };
  const rowByService = new Map(values.map((value) => [value.service, value]));
  const policy = new Map<string, ProviderStatus>(views.map((view) => [view.id, view]));
  const timestamp = (at: Date) => <time dateTime={at.toISOString()}>{format.dateTime(at, { dateStyle: 'short', timeStyle: 'medium', timeZone: 'UTC' })}</time>;
  const pending = values.every(({ service }) => service === 'voice');
  return <div className="mx-auto grid max-w-6xl gap-5 p-5 sm:p-8">
    <header className="space-y-2">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{t('heading')}</h1>
      <p className="max-w-prose text-muted-foreground">{t('hint')}</p>
      <div className="flex flex-wrap gap-2 pt-1"><Button asChild size="sm" variant="outline"><Link href="#openai-capabilities">{t('openAICapabilities')}</Link></Button>
        <Button asChild size="sm" variant="ghost"><Link href="/docs/installation">{t('install')}</Link></Button></div>
    </header>
    {pending && <p role="status" className="rounded-lg border border-border p-3 text-sm">{t('noHeartbeat')}</p>}
    <ul className="grid items-stretch gap-3 md:grid-cols-2 xl:grid-cols-3">{readinessServices.map((key) => {
      const record = rowByService.get(key), provider = policy.get(key), href = links[key], fields = setup[key];
      const generation = generationService(key);
      const status = key === 'execution' && record?.state === 'local' ? 'supervisorUnverified' : record?.state ?? 'notObserved';
      return <li key={key} className="min-w-0">
        <Card className="h-full gap-3 py-4">
          <CardHeader className="gap-1 px-4"><h2 className="text-lg font-semibold">{t(`service.${key}`)}</h2>
            <Badge variant="outline" className="whitespace-normal">{generation ? t(provider?.enabled ? 'enabled' : 'disabled') : t(`state.${status}`)}</Badge>
          </CardHeader>
          <CardContent className="grid gap-3 px-4">
            <dl className="grid gap-2 text-sm">
              <Field label={t('credential')}>{t(`credentials.${record?.credential ?? 'notObserved'}`)}</Field>
              {generation && <Field label={t('catalog')}>{admin(`connectionState.${provider?.connection ?? 'unchecked'}`)}{provider?.checkedAt && <> · {timestamp(provider.checkedAt)}</>}</Field>}
              <Field label={t('compatible')}>{generation ? t('reviewedCount', { compatible: provider?.compatible ?? 0, enabled: provider?.enabledModels ?? 0 }) : t(`compatibility.${key}`)}</Field>
              {generation && <>
                <Field label={t('accountGrants')}>{t('grantCount', { count: provider?.grantedModels ?? 0 })}</Field>
                <Field label={t('nextStep')}>{t(`prerequisite.${providerPrerequisite(provider, record?.credential)}`)}</Field>
              </>}
              {record?.detail === 'disabledHere' && <Field label={t('nextStep')}>{t('allowlistRequired')}</Field>}
              <Field label={t('tested')}>{t(`evidence.${key}`)}</Field>
              <Field label={t('live')}>{t(key === 'openai' ? 'historical' : 'noLive')}</Field>
              {record && <Field label={t('observed')}>{timestamp(record.observedAt)}</Field>}
            </dl>
            <details className="space-y-2 border-t border-border pt-2 text-sm"><summary className="cursor-pointer font-medium">{t('activation')}</summary>
              <p className="leading-6 text-muted-foreground">{t(`action.${key}`)}</p>
              {!!fields?.length && <ul className="grid gap-1" dir="ltr">{fields.map((field) => <li key={field}><code className="rounded bg-muted px-1 text-xs [overflow-wrap:anywhere]">{field}</code></li>)}</ul>}
            </details>
          </CardContent>
          {href && <CardFooter className="mt-auto px-4"><Button asChild size="sm" variant="outline" className="max-w-full whitespace-normal text-start"><Link href={href}>{t('manage', { service: t(`service.${key}`) })}</Link></Button></CardFooter>}
        </Card>
      </li>;
    })}</ul>
    <section id="openai-capabilities" aria-labelledby="openai-capability-title" className="grid gap-3 scroll-mt-4">
      <div><h2 id="openai-capability-title" className="text-xl font-semibold">{t('openAICapabilities')}</h2><p className="mt-1 text-sm text-muted-foreground">{t('openAIWarning')}</p></div>
      <dl className="grid gap-3 md:grid-cols-2">{openAIPaths.map((key) => <div key={key} className="rounded-lg border border-border bg-card p-3 text-sm"><Field label={t(`openAI.${key}.label`)}>{t(`openAI.${key}.hint`)}</Field></div>)}</dl>
    </section>
  </div>;
}
