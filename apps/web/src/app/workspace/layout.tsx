import type { ReactNode } from 'react';
import { mayManage } from '@overdot/core';
import { deploymentPolicy } from '@overdot/core/config';
import { organizationRepository, platformRepository, projectRepository } from '@overdot/db/workspace';
import { getTranslations } from 'next-intl/server';
import { Brand, BrandMark } from '@/components/brand';
import { AgentActivity } from '@/components/agent-activity';
import { WorkspaceAlerts } from '@/components/notification-controls';
import { PreferenceControls } from '@/components/preference-controls';
import { CommunityUpdates } from '@/components/community-updates';
import { previews, version } from '@/server/community-release';
import { WorkspaceFrame } from '@/components/workspace-frame';
import { WorkspaceSessionProvider } from '@/components/workspace-session';
import { getPreferences } from '@/i18n/request';
import { WorkspaceSwitcher } from '@/components/workspace-switcher';
import { getDatabase, requireWorkspace } from '@/server/context';

export default async function WorkspaceLayout({ children }: { children: ReactNode }) {
  const { user, scope, ownerId, repository, operator, invalidSelection } = await requireWorkspace();
  const policy = deploymentPolicy();
  const database = getDatabase();
  const [conversations, agents, projects, memberships, { theme, locale }, organizations, t, activity] = await Promise.all([
    repository.listConversations(), repository.listAgents(), projectRepository(database, ownerId).recent(), projectRepository(database,ownerId).memberships(),getPreferences(),
    policy.organizations ? organizationRepository(database, user.id).list() : [], getTranslations('Organizations'), repository.agentActivity(),
  ]);
  const platform = policy.commercial ? platformRepository(database, user.id) : undefined;
  const platformAvailable = !!platform && (!!await platform.role() || await platform.claimAvailable());
  const workspace = scope.organizationId ?? 'personal';
  const initials = user.name.trim().split(/\s+/u).slice(0, 2).map((part) => Array.from(part)[0] ?? '').join('').toLocaleUpperCase(locale);
  const content = (
    <WorkspaceSessionProvider key={`${user.id}:${workspace}:${invalidSelection}`}>
      <WorkspaceAlerts actor={user.id} workspace={workspace} />
      <AgentActivity initial={activity}>
      <WorkspaceFrame flags={{ operator, organizations: policy.organizations, coding: policy.localCoding, platform: platformAvailable }}
        workspace={workspace} workspaceLabel={scope.name ?? t('personal')}
        switcher={policy.organizations ? <WorkspaceSwitcher key={invalidSelection ? 'expired' : workspace} organizations={organizations} active={invalidSelection ? 'expired' : scope.organizationId} /> : undefined}
        conversations={conversations} agents={agents.map(({ id, name, description, appearance, provider }) => ({ id, name, description, appearance, provider }))}
        projects={projects} memberships={memberships} manage={mayManage(scope)} initials={initials} identity={<strong dir="auto">{user.name}</strong>}
        brand={<Brand href="/workspace" />} mark={<BrandMark className="size-7" />} preferences={<PreferenceControls theme={theme} />}>
        {invalidSelection && <p role="alert" className="mx-5 mt-5 rounded-lg border border-border p-3 text-sm">{t('expired')}</p>}
        {children}
      </WorkspaceFrame>
      </AgentActivity>
    </WorkspaceSessionProvider>
  );
  if (!operator || policy.commercial || process.env.OVERDOT_DESKTOP_PACKAGE === 'store') return content;
  return <CommunityUpdates key={user.id} actor={user.id} version={version} previews={previews}>{content}</CommunityUpdates>;
}
