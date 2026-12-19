import { locales } from '@overdot/core';
import { messages } from '@/i18n/request';
import { deploymentPolicy, managedCommunity } from '@overdot/core/config';
import { readHome } from '@overdot/db/workspace';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { HomeEditor } from '@/components/home-editor';
import { SystemSettings } from '@/components/system-settings';
import { getDatabase, requireWorkspace } from '@/server/context';
import '../../../landing.css';

export default async function HomeSettings() {
  const { operator } = await requireWorkspace();
  if (!operator || deploymentPolicy().commercial) notFound();
  const [state, t] = await Promise.all([readHome(getDatabase()), getTranslations('Portal')]);
  const previews = await Promise.all(locales.map(async (locale) => {
    const { Site, Auth, Portal } = (await messages[locale]()).default;
    const { headline, headlineEnd, open, intro, primary } = Site;
    const { join, inviteMessage, welcome, forgot, support } = Portal;
    return [locale, { Site: { headline, headlineEnd, open, intro, primary }, Auth: { signIn: Auth.signIn },
      Portal: { join, inviteMessage, welcome, forgot, support } }] as const;
  }));
  return <SystemSettings active="home" heading={t('editor')} intro={t('editorIntro')} help="/docs/installation">
    <HomeEditor previews={Object.fromEntries(previews)} initial={state} invite={managedCommunity()} />
  </SystemSettings>;
}
