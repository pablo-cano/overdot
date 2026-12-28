'use client';

import type { Provider } from '@overdot/core';
import type { AgentAppearance } from '@overdot/core/appearance';
import {
  Factory,
  Bell,
  ArrowUpCircle,
  ChevronRight,
  Store,
  BookOpen,
  GraduationCap,
  PanelsTopLeft,
  Bot,
  CalendarClock,
  Code2,
  Folder,
  Globe,
  ListTodo,
  MessageCircle,
  Network,
  Orbit,
  Plug,
  Plus,
  Settings2,
  SlidersHorizontal,
  Shield,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useId, useSyncExternalStore, type ReactNode } from 'react';
import { useAvailableUpdate } from './community-updates';
import { cn } from '@/lib/utils';
import { AgentAvatar } from './agent-avatar';
import { ActivityAvatar } from './agent-activity';

const navigation = [
  { href: '/workspace', label: 'home', icon: Orbit },
  { href: '/workspace/agents', label: 'agents', icon: Bot },
  { href: '/workspace/projects', label: 'projects', icon: Folder },
  { href: '/workspace/map', label: 'map', icon: Network },
  {href:'/workspace/pages',label:'pages',icon:PanelsTopLeft},
  { href: '/workspace/practice', label: 'practice', icon: GraduationCap },
  { href: '/workspace/store', label: 'store', icon: Store },
  { href: '/workspace/activity', label: 'activity', icon: Bell },
  { href: '/workspace/tasks', label: 'tasks', icon: ListTodo },
  { href: '/workspace/automations', label: 'automations', icon: CalendarClock },
  { href: '/workspace/integrations', label: 'integrations', icon: Plug },
  { href: '/workspace/settings', label: 'settings', icon: Settings2 },
] as const;

export type ConversationLink = { id: string; title: string; agentId?: string };
export type AgentLink = {
  id: string;
  name: string | null;
  description: string;
  provider: Provider;
  appearance?: AgentAppearance | null;
};
export type ProjectLink = { id: string; name: string; members?: string[] };
export type NavigationFlags = { factory?: boolean; operator: boolean; organizations: boolean; coding: boolean; platform: boolean };

export function workspaceDestinations({ factory, operator, organizations, coding, platform }: NavigationFlags) {
  return [
    ...(factory?[{href:'/workspace/factory',label:'factory',icon:Factory} as const]:[]),
    ...navigation,
    ...(coding ? [{ href: '/workspace/coding', label: 'coding', icon: Code2 } as const] : []),
    ...(organizations ? [{ href: '/workspace/organizations', label: 'organizations', icon: UsersRound } as const] : []),
    ...(operator ? [{ href: '/workspace/admin', label: 'admin', icon: Shield } as const] : []),
    ...(platform ? [{ href: '/workspace/platform', label: 'platform', icon: Shield } as const] : []),
  ];
}

export function workspaceDestinationActive(pathname: string, href: string) {
  return (
    pathname === href ||
    (href !== '/workspace' && pathname.startsWith(`${href}/`)) ||
    (href === '/workspace/activity' && ['/workspace/approvals', '/workspace/notifications'].includes(pathname))
  );
}

function NavigationLink({
  href,
  icon: Icon,
  label,
  active,
  onNavigate,
  className,
}: {
  href: string;
  icon: LucideIcon;
  label: string;
  active?: boolean;
  onNavigate?: () => void;
  className?: string;
}) {
  return (
    <Link
      href={href}
      prefetch={false}
      title={label}
      aria-label={label}
      onNavigate={onNavigate}
      aria-current={active ? 'page' : undefined}
      className={cn('archive-rail-link', className)}
    >
      <Icon aria-hidden="true" />
      <span className="archive-rail-caption">{label}</span>
    </Link>
  );
}

function watchRail(notify: () => void) {
  window.addEventListener('storage', notify);
  window.addEventListener('overdot-rail', notify);
  return () => {
    window.removeEventListener('storage', notify);
    window.removeEventListener('overdot-rail', notify);
  };
}

export function RailSection({
  name,
  label,
  action,
  children,
}: {
  name: string;
  label: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  const key = 'overdot.rail.' + name;
  const hidden = useSyncExternalStore(
    watchRail,
    () => {
      try {
        return localStorage.getItem(key) === 'closed';
      } catch {
        return false;
      }
    },
    () => false,
  );
  function toggle() {
    try {
      localStorage.setItem(key, hidden ? 'open' : 'closed');
      window.dispatchEvent(new Event('overdot-rail'));
    } catch {
      return;
    }
  }
  return (
    <section aria-label={label}>
      <div className="archive-rail-section-heading">
        <h2 className="archive-rail-caption min-w-0 flex-1">
          <button
            type="button"
            className="flex min-h-8 w-full items-center gap-1 text-left hover:text-foreground"
            aria-controls={id}
            aria-expanded={!hidden}
            onClick={toggle}
          >
            <ChevronRight
              className={cn('size-3 shrink-0 transition-transform', !hidden && 'rotate-90')}
              aria-hidden="true"
            />
            <span className="truncate">{label}</span>
          </button>
        </h2>
        {action}
      </div>
      <div id={id} className={hidden ? 'rail-folded' : undefined}>
        {children}
      </div>
    </section>
  );
}

export function ProjectMark({ members, agents }: { members?: string[]; agents: Pick<AgentLink, 'id' | 'appearance'>[] }) {
  const membersById = members?.flatMap((id) => agents.find((a) => a.id === id) ?? []).slice(0, 4);
  if (!membersById?.length) return <Folder aria-hidden="true" className="size-4 shrink-0" />;
  return (
    <span
      aria-hidden="true"
      className={cn('grid size-7 shrink-0 place-content-center', membersById.length > 1 ? 'grid-cols-2' : 'grid-cols-1')}
    >
      {membersById.map((a) => (
        <AgentAvatar
          key={a.id}
          agentId={a.id}
          appearance={a.appearance}
          className={cn('bg-transparent', membersById.length > 1 ? 'size-[15px]' : 'size-7')}
        />
      ))}
    </span>
  );
}

export function WorkspaceNav({
  flags,
  agents,
  projects,
  manage,
  selectedAgent,
  onNavigate,
  children,
}: {
  flags: NavigationFlags;
  agents: AgentLink[];
  projects: ProjectLink[];
  manage: boolean;
  selectedAgent: string | null;
  onNavigate?: () => void;
  children: ReactNode;
}) {
  const t = useTranslations('Workspace');
  const agentText = useTranslations('Agents');
  const pathname = usePathname();
  const choices = workspaceDestinations(flags).filter(
    ({ label }) =>
      (label !== 'practice' || manage) &&
      label !== 'home' &&
      label !== 'projects' &&
      label !== 'settings' &&
      label !== 'integrations' &&
      label !== 'admin' &&
      label !== 'organizations',
  );
  return (
    <nav aria-label={t('navigation')} className="archive-rail-nav">
      <div className="archive-rail-primary">
        <NavigationLink
          href="/workspace"
          icon={Orbit}
          label={t('home')}
          active={pathname === '/workspace' && !selectedAgent}
          onNavigate={onNavigate}
        />
        <NavigationLink
          href="/workspace#new-prompt"
          icon={MessageCircle}
          label={t('newConversation')}
          onNavigate={onNavigate}
        />
      </div>
      <RailSection
        name="agents"
        label={t('contacts')}
        action={
          manage && (
            <Link
              href="/workspace/agents/new"
              prefetch={false}
              title={t('addContact')}
              aria-label={t('addContact')}
              onNavigate={onNavigate}
              className="archive-rail-add"
            >
              <Plus aria-hidden="true" />
            </Link>
          )
        }
      >
        <div className="grid gap-1">
          {agents.map(({ id, name, description, provider, appearance }) => {
            const label = name ?? agentText('defaultName');
            const editing = pathname === `/workspace/agents/${id}`;
            return (
              <div key={id} className="archive-contact-row">
                <Link
                  href={`/workspace?agent=${id}`}
                  prefetch={false}
                  title={label}
                  aria-current={!editing && selectedAgent === id ? 'page' : undefined}
                  onNavigate={onNavigate}
                  className="archive-rail-contact"
                >
                  <ActivityAvatar agentId={id} appearance={appearance} className="size-9 bg-transparent" />
                  <span className="archive-rail-contact-copy archive-rail-caption">
                    <strong dir="auto">{label}</strong>
                    <span dir="auto">{description || agentText(provider)}</span>
                  </span>
                </Link>
                <Link
                  href={`/workspace/agents/${id}`}
                  onNavigate={onNavigate}
                  prefetch={false}
                  aria-current={editing ? 'page' : undefined}
                  className="archive-contact-settings archive-rail-caption"
                  title={agentText(manage ? 'edit' : 'view')}
                  aria-label={t('configureContact', { agent: label })}
                >
                  <SlidersHorizontal aria-hidden="true" className="size-4" />
                </Link>
              </div>
            );
          })}
        </div>
      </RailSection>
      <RailSection name="projects" label={t('projects')}>
        <NavigationLink
          href="/workspace/projects"
          icon={Folder}
          label={t('projects')}
          active={pathname === '/workspace/projects'}
          onNavigate={onNavigate}
        />
        {projects.map(({ id, name, members }) => {
          const href = `/workspace/projects/${id}`;
          return (
            <Link
              key={id}
              href={href}
              prefetch={false}
              onNavigate={onNavigate}
              aria-current={workspaceDestinationActive(pathname, href) ? 'page' : undefined}
              aria-label={name}
              title={name}
              className="archive-rail-link archive-rail-project"
            >
              <ProjectMark members={members} agents={agents} />
              <span className="archive-rail-caption" dir="auto">
                {name}
              </span>
            </Link>
          );
        })}
      </RailSection>
      {children}
      <RailSection name="workspace" label={t('workspaceGroup')}>
        {choices.map(({ href, label, icon }) => (
          <NavigationLink
            key={href}
            href={href}
            icon={icon}
            label={t(label)}
            active={workspaceDestinationActive(pathname, href)}
            onNavigate={onNavigate}
          />
        ))}
      </RailSection>
    </nav>
  );
}

export function WorkspaceFooter({ onNavigate, children }: { onNavigate?: () => void; children: ReactNode }) {
  const t = useTranslations();
  const pathname = usePathname();
  const update = useAvailableUpdate();
  return (
    <footer className="archive-rail-footer">
      {update && <NavigationLink href="/workspace/settings?section=about" icon={ArrowUpCircle}
        label={t('Updates.available', { version: update.version })} className="bg-accent text-foreground" onNavigate={onNavigate} />}
      <NavigationLink href="/" icon={Globe} label={t('Workspace.website')} onNavigate={onNavigate} />
      <NavigationLink href="/docs" icon={BookOpen} label={t('Site.documentation')} onNavigate={onNavigate} />
      <NavigationLink
        href="/workspace/settings"
        icon={Settings2}
        label={t('Workspace.settings')}
        active={workspaceDestinationActive(pathname, '/workspace/settings')}
        onNavigate={onNavigate}
      />
      {children}
    </footer>
  );
}

export function RecentConversations({
  conversations,
  agents,
  onNavigate,
}: {
  conversations: ConversationLink[];
  agents?: AgentLink[];
  onNavigate?: () => void;
}) {
  const t = useTranslations('Workspace');
  const pathname = usePathname();
  if (!conversations.length)
    return <p className="px-2.5 py-2 text-xs leading-5 text-muted-foreground">{t('noConversations')}</p>;
  return (
    <ul className="grid gap-0.5">
      {conversations.map(({ id, title, agentId }) => {
        const href = `/workspace/conversations/${id}`;
        const agent = agentId ? agents?.find(({ id }) => id === agentId) : undefined;
        return (
          <li key={id} className="min-w-0">
            <Link
              href={href}
              prefetch={false}
              title={title}
              aria-label={title}
              aria-current={pathname === href ? 'page' : undefined}
              onNavigate={onNavigate}
              className="archive-rail-thread flex min-h-11 items-center gap-2 rounded-lg px-2.5 text-sm text-muted-foreground hover:bg-accent hover:text-foreground aria-[current=page]:bg-accent aria-[current=page]:text-foreground min-[760px]:min-h-8"
            >
              {agent ? (
                <ActivityAvatar agentId={agent.id} appearance={agent.appearance} className="size-6 bg-transparent" />
              ) : (
                <MessageCircle className="size-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="archive-rail-thread-title truncate" dir="auto">
                {title}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
