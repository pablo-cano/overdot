import { githubAdmin } from '@overdot/db/workspace';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { GitHubOnboarding } from '@/components/github-onboarding';
import { SystemSettings } from '@/components/system-settings';
import { getDatabase, requireWorkspace } from '@/server/context';

export default async function GitHubAdministrationPage() {
  const { operator } = await requireWorkspace();
  if (!operator) notFound();
  const [t, overview] = await Promise.all([getTranslations('GitHubAdmin'), githubAdmin(getDatabase()).overview()]);
  return <SystemSettings active="github" heading={t('headline')} intro={t('intro')} help="/docs/github">
    <GitHubOnboarding overview={overview} />
  </SystemSettings>;
}
