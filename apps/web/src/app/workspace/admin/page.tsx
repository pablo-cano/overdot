import { generationProviders, generationProviderSchema } from '@overdot/core';
import { modelControl } from '@overdot/db/workspace';
import { Asterisk, Hexagon, Orbit, Sparkle } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { AccountAccess } from '@/components/account-access';
import { ModelAdministration } from '@/components/model-administration';
import { SystemSettings } from '@/components/system-settings';
import { getDatabase, requireWorkspace } from '@/server/context';

const providerIcons = { openai: Hexagon, anthropic: Asterisk, google: Sparkle, xai: Orbit, openrouter: Orbit };

export default async function AdministrationPage({ searchParams }: { searchParams: Promise<{ provider?: string; section?: string }> }) {
  const [{ operator }, query] = await Promise.all([requireWorkspace(), searchParams]);
  if (!operator) notFound();
  const selected = generationProviderSchema.safeParse(query.provider ?? 'openai');
  if (!selected.success) notFound();
  const control = modelControl(getDatabase());
  const t = await getTranslations();
  if (query.section === 'users') {
    const access = await control.accountAccess();
    return (
      <SystemSettings active="people" heading={t('Access.title')} intro={t('Access.intro')} help="/docs/installation">
        <AccountAccess {...access} />
        <Link className="mt-4 inline-block text-sm underline underline-offset-4" href={`/workspace/admin?provider=${selected.data}`}>
          {t('Access.configure')}
        </Link>
      </SystemSettings>
    );
  }
  const [overview, statuses] = await Promise.all([control.overview(selected.data), control.providerStatuses()]);
  const ActiveIcon = providerIcons[selected.data];
  const providerName = t(`Agents.${selected.data}`);
  return (
    <SystemSettings active="providers" heading={t('Admin.headline')} intro={t('Admin.intro')} eyebrow={t('Admin.providers')} help="/docs/installation">
      <div className="grid min-w-0 gap-4 min-[1480px]:grid-cols-[190px_minmax(0,1fr)]">
        <nav className="grid min-w-0 grid-cols-2 content-start gap-1 min-[1480px]:grid-cols-1" aria-label={t('Admin.providers')} data-slot="settings-provider-navigation">
          {generationProviders.map((provider) => {
            const Icon = providerIcons[provider];
            const name = t(`Agents.${provider}`);
            const count = statuses.find(({ id }) => id === provider)?.enabledModels ?? 0;
            const countId = `settings-provider-model-count-${provider}`;
            return <Link key={provider} aria-describedby={countId} aria-current={provider === selected.data ? 'page' : undefined}
              className="flex min-w-0 items-center gap-1.5 sm:gap-2.5 rounded-xl border border-transparent p-2 text-xs sm:text-sm leading-tight hover:bg-sidebar focus-visible:-outline-offset-2 aria-[current=page]:border-border aria-[current=page]:bg-sidebar"
              href={`/workspace/admin?provider=${provider}`}>
              <span aria-hidden="true" className="hidden size-8 shrink-0 sm:grid place-items-center rounded-lg border border-border bg-background text-sm font-semibold"><Icon className="size-4" /></span>
              <span className="grid min-w-0 gap-1"><span className="truncate font-semibold">{name}</span><span id={countId} aria-hidden="true" className="text-xs text-muted-foreground">{t('Settings.enabledModelCount', { count })}</span></span>
            </Link>;
          })}
        </nav>
        <div className="grid min-w-0 content-start gap-4">
          <div className="flex items-center gap-3 border-b border-border pb-3.5">
            <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-xl border border-border bg-background text-sm font-semibold"><ActiveIcon className="size-5" /></span>
            <div className="grid min-w-0 gap-1"><p className="text-sm font-semibold">{providerName}</p>
              <p className="text-xs text-muted-foreground">{t('Settings.discoveredModelCount', { count: overview.models.filter(({ discovered }) => discovered).length })}</p>
            </div>
          </div>
          <ModelAdministration key={selected.data} target={selected.data} overview={overview} embedded />
          <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-border pt-3 text-sm text-muted-foreground underline-offset-3">
            <Link href="/workspace/settings#model-defaults" className="hover:underline">{t('Models.headline')}</Link>
            <Link href="/workspace/readiness" className="hover:underline">{t('Readiness.heading')}</Link>
            <Link href="/workspace/setup" className="hover:underline">{t('Setup.heading')}</Link>
            <Link href="/workspace/admin/github" className="hover:underline">{t('GitHubAdmin.headline')}</Link>
          </div>
        </div>
      </div>
    </SystemSettings>
  );
}
