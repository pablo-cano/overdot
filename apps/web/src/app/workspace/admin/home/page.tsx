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
  return <SystemSettings active="home" heading={t('editor')} intro={t('editorIntro')} help="/docs/installation">
    <HomeEditor initial={state} invite={managedCommunity()} />
  </SystemSettings>;
}
