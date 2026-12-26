import {connectView} from "@overdot/db/workspace";
import {Devices} from "@/components/devices";
import {apps} from '@overdot/db/workspace';
import {Developer} from '@/components/developer';
import { InstallOverdot } from '@/components/pwa';
import { AboutOverdot } from '@/components/community-updates';
import { previews, version } from '@/server/community-release';
import { RecoveryKit } from '@/components/password-recovery';
import { ArrowUpRight } from 'lucide-react';
import { generationProviders, mayManage, modelProvider } from '@overdot/core';
import { DesktopMenu } from '@/components/welcome/desktop-menu';
import { deploymentPolicy, desktopCommunity } from '@overdot/core/config';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { setupAvailable } from '@/server/setup';
import { getTranslations } from 'next-intl/server';
import { ModelSettingsForm } from '@/components/model-settings-form';
import { SettingsForm, SignOutButton } from '@/components/settings-form';
import { SystemSettings } from '@/components/system-settings';
import { getPreferences } from '@/i18n/request';
import { outstandingWork } from '@overdot/db/workspace';
import { getDatabase, requireWorkspace } from '@/server/context';

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ section?: string }> }) {
  const [{ user, repository, models, scope, operator }, preferences, t, { section }] = await Promise.all([
    requireWorkspace(), getPreferences(), getTranslations(), searchParams,
  ]);
  const policy = deploymentPolicy();
  const manage = mayManage(scope);
  if (section === 'about' && !policy.commercial) {
    const target = process.env.OVERDOT_DESKTOP_PACKAGE;
    const platform = desktopCommunity() && (target === 'windows' || target === 'mac' || target === 'linux' ||
      target === 'ubuntu' || target === 'store') ? target : 'server';
    return <SystemSettings active="about" heading={t('Updates.about')} help="/docs/installation">
      <AboutOverdot outstanding={await outstandingWork(getDatabase(),scope.ownerId)} version={version} previews={previews} platform={platform} />
    </SystemSettings>;
  }
  if (section === 'tools') redirect('/workspace/integrations');
  if (section === 'models' && operator) redirect('/workspace/admin');
  const preference = manage ? await repository.modelPreference() : undefined;
  if (section === 'models' && preference) {
    const setup = !scope.organizationId && await setupAvailable();
    return <SystemSettings active="providers" heading={t('Admin.providers')} intro={t('Settings.accountAccess')} help="/docs/agents">
      <div className="grid min-w-0 max-w-3xl gap-5">
        <ul aria-label={t('Settings.providerAccess')} className="grid min-w-0 gap-2 sm:grid-cols-2">
          {generationProviders.map((provider) => {
            const available = models.filter((model) => modelProvider(model) === provider);
            return <li key={provider} className="grid min-w-0 content-start gap-1.5 rounded-xl border p-3.5">
              <span className="flex items-center gap-2 text-sm font-semibold">
                <span aria-hidden="true" className={available.length ? 'size-2 rounded-full bg-primary' : 'size-2 rounded-full border border-muted-foreground'} />
                {t(`Agents.${provider}`)}
              </span>
              <span className="text-xs leading-5 text-muted-foreground [overflow-wrap:anywhere]">{available.length ? available.map(({ id }) => id).join(' · ') : t('Settings.noProviderAccess')}</span>
            </li>;
          })}
        </ul>
        {setup && <Link href="/workspace/setup" className="flex w-fit items-center gap-2 text-sm font-semibold underline underline-offset-4">{t('Setup.start')}<ArrowUpRight aria-hidden="true" className="size-4" /></Link>}
        <ModelSettingsForm preference={preference} models={models} />
      </div>
    </SystemSettings>;
  }

  const account = [
    { label: t('Auth.name'), value: user.name },
    { label: t('Auth.email'), value: user.email },
    { label: t('Settings.workspaceName'), value: scope.name ?? t('Workspace.personal') },
    { label: t('Site.installation'), value: policy.commercial ? t('Site.cloud') :
      <Link className="underline underline-offset-4" href="/workspace/settings?section=about">{t('Site.community')} · {version}</Link> },
  ];
  return (
    <SystemSettings active="workspace" heading={t('Settings.workspaceSection')} intro={t('Settings.intro')}>
      <div className="grid min-w-0 gap-5">
        <dl className="grid gap-4 rounded-xl bg-sidebar p-4 sm:grid-cols-2">
          {account.map(({ label, value }) => <div key={label} className="grid min-w-0 gap-1">
            <dt className="text-xs text-muted-foreground">{label}</dt><dd dir="auto" className="min-w-0 text-sm font-medium [overflow-wrap:anywhere]">{value}</dd>
          </div>)}
        </dl>
        <InstallOverdot />
        {manage&&<Devices key={"device-"+scope.ownerId} initial={await connectView(getDatabase(),scope.ownerId,scope.actorId)}/>}
        {manage&&<Developer key={scope.ownerId} initial={await apps(getDatabase(),scope.ownerId,scope.actorId)}/>}
        <SettingsForm preferences={preferences} />
        {desktopCommunity() && <DesktopMenu />}
        {preference && <ModelSettingsForm preference={preference} models={models} />}
        <RecoveryKit />
        <section aria-labelledby="account-heading" className="grid min-w-0 gap-3 border-t border-border pt-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <div className="min-w-0">
            <h3 id="account-heading" className="mb-1.5 text-base font-semibold">{t('Settings.profile')}</h3>
            <dl><dt className="text-xs text-muted-foreground">{t('Settings.accountId')}</dt><dd className="font-mono text-xs [overflow-wrap:anywhere]">{user.id}</dd></dl>
          </div>
          <SignOutButton />
        </section>
      </div>
    </SystemSettings>
  );
}
