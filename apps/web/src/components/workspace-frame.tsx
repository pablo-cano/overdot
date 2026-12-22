'use client';

import { CircleHelp, Menu, PanelLeftClose, PanelLeftOpen, Search, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Memberships,type Membership } from './memberships';
import { ActivityAvatar } from './agent-activity';
import { ConversationFinder } from './conversation-finder';
import { SignOutButton } from './settings-form';
import { Button } from './ui/button';
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetDescription } from './ui/sheet';
import { RailSection, RecentConversations, WorkspaceFooter, WorkspaceNav, workspaceDestinationActive, workspaceDestinations, type AgentLink, type ConversationLink, type NavigationFlags, type ProjectLink } from './workspace-nav';
import { useWorkspaceSession } from './workspace-session';
import { ChangeView,useDotView } from './dot/view';
import { useRecoveryNavigation } from './dot/recovery';
import { DotNavigation } from './dot/sidebar';
import './dot/view.css';
import './workspace-rail.css';

const settingsDestinations = ['/workspace/settings', '/workspace/admin', '/workspace/integrations', '/workspace/github', '/workspace/organizations'];

function NavigationThreads({ pinned, recent, agents, agentName, onNavigate }: {
  pinned: ConversationLink[]; recent: ConversationLink[]; agents: AgentLink[]; agentName?: string; onNavigate?: () => void;
}) {
  const t = useTranslations('Workspace');
  if (!pinned.length && !recent.length && !agentName) return null;
  return <div className="archive-rail-history space-y-3">
    {pinned.length > 0 && <section><h2 className="archive-rail-heading">{t('pinned')}</h2><RecentConversations conversations={pinned} agents={agents} onNavigate={onNavigate} /></section>}
    {(recent.length > 0 || agentName) && <RailSection name="recent" label={agentName ? t('agentHistory',{agent:agentName}) : t('recent')}>
      <RecentConversations conversations={recent} agents={agents} onNavigate={onNavigate} />
    </RailSection>}
  </div>;
}

export function WorkspaceFrame({ brand, mark, preferences, identity, flags, conversations: serverConversations, agents, projects: serverProjects, memberships: serverMemberships, manage, initials, children, workspace, workspaceLabel, switcher }: {
  brand: ReactNode; mark: ReactNode; preferences: ReactNode; identity: ReactNode; flags: NavigationFlags; conversations: ConversationLink[];
  agents: AgentLink[]; projects: ProjectLink[]; memberships: Membership[]; manage: boolean; initials: string; children: ReactNode; workspace: string; workspaceLabel: string; switcher: ReactNode;
}) {
  const t = useTranslations();
  const pathname = usePathname();
  const params = useSearchParams();
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [search, setSearch] = useState(false);
  const drawerOrigin = useRef<HTMLElement | null>(null);
  const searchOrigin = useRef<HTMLElement | null>(null);
  const searchAfterDrawer = useRef(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const { pins } = useWorkspaceSession();
  const {simple,failed,recoverNavigation}=useDotView();
  const recovered=useRecoveryNavigation(recoverNavigation,pathname);
  const conversations:ConversationLink[]=recovered?.conversations??serverConversations;
  const projects:ProjectLink[]=recovered?.projects??serverProjects;
  const memberships:Membership[]=recovered?.memberships??serverMemberships;
  const pinned = pins.map((pin) => ({ ...pin, agentId: conversations.find(({ id }) => id === pin.id)?.agentId }));
  const pinnedIds = new Set(pinned.map(({ id }) => id));
  const recent = conversations.filter(({ id }) => !pinnedIds.has(id));
  const destinations = workspaceDestinations(flags);
  const destination = destinations.find(({ href }) => workspaceDestinationActive(pathname, href));
  const conversation = pathname.startsWith('/workspace/conversations/');
  const conversationAgent = conversation ? conversations.find(({ id }) => pathname === `/workspace/conversations/${id}`)?.agentId : undefined;
  const selectedAgent = agents.find(({ id }) => pathname === `/workspace/agents/${id}` || (pathname === '/workspace' && params.get('agent') === id) || conversationAgent === id);
  const selectedAgentName = selectedAgent ? selectedAgent.name ?? t('Agents.defaultName') : undefined;
  const membership=selectedAgent&&<Memberships name={selectedAgentName!} projects={memberships.filter(p=>p.agent===selectedAgent.id)}/>;
  const visibleRecent = selectedAgent ? recent.filter(({ agentId }) => agentId === selectedAgent.id) : recent;
  const titleLabel = settingsDestinations.some((href) => workspaceDestinationActive(pathname, href)) ? 'settings' : destination?.label;
  const title = selectedAgentName ?? (titleLabel ? t(`Workspace.${titleLabel}`) : workspaceLabel);
  const closeDrawer = () => setDrawer(false);
  const closeSearch = () => setSearch(false);

  function openSearch(from: HTMLElement) {
    searchOrigin.current = drawer ? drawerOrigin.current : from;
    if (drawer) {
      searchAfterDrawer.current = true;
      setDrawer(false);
    } else setSearch(true);
  }

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || (!event.ctrlKey && !event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'k') return;
      if (document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]')) return;
      event.preventDefault();
      searchOrigin.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setSearch(true);
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);

  function restoreFocus(event: Event, source: HTMLElement | null) {
    event.preventDefault();
    if (source?.isConnected && source.getClientRects().length) source.focus({ preventScroll: true });
    else document.getElementById('main')?.focus({ preventScroll: true });
  }

  function drawerClosed(event: Event) {
    if (!searchAfterDrawer.current) return restoreFocus(event, drawerOrigin.current);
    event.preventDefault();
    searchAfterDrawer.current = false;
    setSearch(true);
  }

  const navigationButton = (className?: string) => <Button variant="ghost" size="icon" type="button" className={className}
    aria-label={t('Workspace.openNavigation')} aria-haspopup="dialog" onClick={(event) => { drawerOrigin.current = event.currentTarget; setDrawer(true); }}><Menu aria-hidden="true" /></Button>;
  const searchButton = (full: boolean) => {
    const trigger = <button type="button" className={full ? 'archive-rail-search-trigger' : 'archive-bar-search'}
      aria-label={t('Workspace.quickSearch')} title={t('Workspace.quickSearch')} aria-haspopup="dialog" aria-keyshortcuts="Control+k Meta+k"
      onClick={(event) => openSearch(event.currentTarget)}>
      <Search aria-hidden="true" />
      {full && <span className="archive-rail-caption">{t('Workspace.searchLabel')}</span>}
    </button>;
    return full ? <div className="archive-rail-search">{trigger}<kbd className="archive-rail-caption" aria-hidden="true">Ctrl K</kbd></div> : trigger;
  };
  const accountLabel = t('Settings.profile');
  const account = <Link href="/workspace/settings" prefetch={false} aria-label={initials ? `${initials} · ${accountLabel}` : accountLabel} title={accountLabel} className="archive-account-avatar">{initials}</Link>;
  const routeAvatar = selectedAgent && <ActivityAvatar agentId={selectedAgent.id} appearance={selectedAgent.appearance} className="size-9 bg-transparent" />;
  const nav = (onNavigate?: () => void) => <WorkspaceNav flags={flags} agents={agents} projects={projects} manage={manage} selectedAgent={selectedAgent?.id ?? null} onNavigate={onNavigate}>
    <NavigationThreads pinned={pinned} recent={visibleRecent} agents={agents} agentName={selectedAgentName} onNavigate={onNavigate} />
  </WorkspaceNav>;
  const footer = (onNavigate?: () => void) => <WorkspaceFooter onNavigate={onNavigate}>
    <ChangeView close={onNavigate}/>
    <div className="archive-rail-account">
      <Link href="/workspace/settings" prefetch={false} onNavigate={onNavigate} className="archive-rail-profile" title={accountLabel}>
        <span className="archive-account-avatar">{initials}</span>
        <span className="archive-rail-profile-copy archive-rail-caption">{identity}<small dir="auto">{workspaceLabel}</small></span>
        <span className="sr-only">{accountLabel}</span>
      </Link>
      <div className="archive-rail-caption"><SignOutButton compactLabel={t('Workspace.signOutWorkspace')} /></div>
    </div>
    {conversation && !onNavigate && <div className="archive-rail-chat-preferences">{preferences}</div>}
  </WorkspaceFooter>;

  return (
    <div className={simple?'dot-workspace':'studio-workspace archive-workspace'} data-chat={simple&&conversation||undefined} data-rail-collapsed={collapsed || undefined}>
      {simple?<DotNavigation agents={agents} account={account} switcher={switcher} workspaceLabel={workspaceLabel}/>:<>
      <header className="studio-mobile-bar archive-mobile-bar">
        {navigationButton('size-11')}
        <p dir="auto" title={conversation ? workspaceLabel : title} className="archive-bar-title">{conversation ? workspaceLabel : title}</p>
        {!conversation&&selectedAgent&&<div className="flex max-w-[32%] min-w-0">{membership}</div>}
        {searchButton(false)}
        {preferences}
        {account}
      </header>
      <aside className="archive-rail archive-desktop-rail" aria-label={workspaceLabel}>
        <div className="archive-rail-brand-row">
          <div className="archive-rail-brand archive-rail-caption">{brand}</div>
          <Link href="/workspace" prefetch={false} className="archive-rail-mark" aria-label={t('Common.home')}>{mark}</Link>
          {navigationButton('archive-rail-tablet-menu size-9')}
          <Button variant="ghost" size="icon" type="button" className="archive-rail-toggle size-8"
            aria-label={t(collapsed ? 'Workspace.expand' : 'Workspace.collapse')}
            onClick={() => setCollapsed((value) => !value)}>{collapsed ? <PanelLeftOpen aria-hidden="true" /> : <PanelLeftClose aria-hidden="true" />}</Button>
        </div>
        {searchButton(true)}
        {switcher && <div className="archive-rail-switcher archive-rail-caption">{switcher}</div>}
        {nav()}
        {footer()}
      </aside>
      <Sheet open={drawer} onOpenChange={setDrawer}>
        <SheetContent side="left" closeLabel={t('Common.close')} showCloseButton={false} onCloseAutoFocus={drawerClosed}
          className="archive-rail archive-mobile-rail h-dvh w-[min(300px,90vw)] gap-0 bg-sidebar">
          <SheetHeader className="sr-only"><SheetTitle>{t('Workspace.navigation')}</SheetTitle><SheetDescription>{workspaceLabel}</SheetDescription></SheetHeader>
          <div className="archive-rail-brand-row">
            <div className="archive-rail-brand">
              <Link href="/workspace" prefetch={false} aria-label={t('Common.home')} onNavigate={closeDrawer}>{mark}<span>overdot</span></Link>
            </div>
            <SheetClose asChild><Button type="button" size="icon" variant="ghost" className="size-10" aria-label={t('Common.close')}><X aria-hidden="true" /></Button></SheetClose>
          </div>
          {searchButton(true)}
          {switcher && <div className="archive-rail-switcher">{switcher}</div>}
          {nav(closeDrawer)}
          {footer(closeDrawer)}
        </SheetContent>
      </Sheet>
      </>}
      <Sheet open={search} onOpenChange={setSearch}>
        <SheetContent side="top" closeLabel={t('Common.close')} onCloseAutoFocus={(event) => restoreFocus(event, searchOrigin.current)}
          onOpenAutoFocus={(event) => { if (searchInput.current) { event.preventDefault(); searchInput.current.focus(); } }}
          className="mx-auto max-h-[85dvh] w-full max-w-xl gap-0 overflow-hidden rounded-b-xl">
          <SheetHeader className="pr-12"><SheetTitle>{t('Workspace.quickSearch')}</SheetTitle><SheetDescription className="[overflow-wrap:anywhere]">{t('Workspace.quickSearchHint', { workspace: workspaceLabel })}</SheetDescription></SheetHeader>
          <div className="min-h-0 space-y-3 overflow-y-auto overscroll-contain px-4 pb-5">
            <ConversationFinder inputRef={searchInput} recent={[...pins, ...recent]} onNavigate={closeSearch}
              destinations={destinations.map(({ href, label }) => ({ href, title: t(`Workspace.${label}`) }))} />
          </div>
        </SheetContent>
      </Sheet>
      <div className={simple?'dot-content':'min-w-0'}>
        {failed&&<p role="alert" className="border-b bg-card p-3 text-sm">{t('Dot.unsaved')}</p>}
        {!simple&&!conversation && <header className="archive-desktop-bar">
          {routeAvatar}<p dir="auto" title={title} className="archive-bar-title">{title}</p>{membership}
          <Link href="/docs" prefetch={false} aria-label={t('ProductDocs.index')} title={t('ProductDocs.index')} className="archive-bar-help"><CircleHelp aria-hidden="true" /></Link>
          {preferences}
          {account}
        </header>}
        <main id="main" data-workspace={workspace} tabIndex={-1} className="min-w-0">{children}</main>
      </div>
    </div>
  );
}
