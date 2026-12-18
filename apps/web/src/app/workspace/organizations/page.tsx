import { idSchema } from '@overdot/core';
import { deploymentPolicy } from '@overdot/core/config';
import { organizationRepository } from '@overdot/db/workspace';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { OrganizationManager } from '@/components/organizations';
import { SystemSettings } from '@/components/system-settings';
import { getPreferences } from '@/i18n/request';
import { getDatabase, requireWorkspace } from '@/server/context';

export default async function OrganizationsPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  if (!deploymentPolicy().organizations) notFound();
  const [{ scope, user }, { id }, t, prefs] = await Promise.all([
    requireWorkspace(),
    searchParams,
    getTranslations('Organizations'),
    getPreferences(),
  ]);
  if (id && !idSchema.safeParse(id).success) notFound();
  const repo = organizationRepository(getDatabase(), user.id);
  const [available, invitations] = await Promise.all([repo.list(), repo.invitations()]);
  const desired = id ?? scope.organizationId ?? available[0]?.id;
  const selected = available.find((organization) => organization.id === desired);
  if (id && !selected) notFound();
  const roster = selected && selected.role !== 'member' ? await repo.roster(selected.id) : undefined;
  return (
    <SystemSettings active="spaces" heading={t('heading')} intro={t('intro')} help="/docs/teams">
      <OrganizationManager
        key={selected?.id ?? 'account'}
        available={available}
        selected={selected}
        accountId={user.id}
        timeZone={prefs.timeZone ?? undefined}
        invitations={invitations}
        roster={roster}
      />
    </SystemSettings>
  );
}
