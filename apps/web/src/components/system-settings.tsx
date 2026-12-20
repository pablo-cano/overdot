import { mayManage } from '@overdot/core';
import { deploymentPolicy } from '@overdot/core/config';
import { Info, PanelsTopLeft, Building2, GitBranch, ChartNoAxesColumn, CircleHelp, CreditCard, KeyRound, Plug, ShieldCheck, UsersRound, Wrench } from 'lucide-react';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { requireWorkspace } from '@/server/context';

const icons = {
  workspace: Building2,
  providers: KeyRound,
  connections: Plug,
  github: GitBranch,
  usage: ChartNoAxesColumn,
  tools: Wrench,
  spaces: UsersRound,
  people: UsersRound,
  home: PanelsTopLeft,
  billing: CreditCard,
  about: Info,
};

type Section = keyof typeof icons;
type SectionLink = { id: Section; label: string; href: string };

export async function SystemSettings({ active, heading, intro, eyebrow, help = '/docs/capabilities', children }: {
  active: Section; heading: string; intro?: string; eyebrow?: string; help?: string; children: ReactNode;
}) {
  const [{ scope, operator }, t] = await Promise.all([requireWorkspace(), getTranslations()]);
  const policy = deploymentPolicy();
  const sections: SectionLink[] = [
    { id: 'workspace', label: t('Settings.workspaceSection'), href: '/workspace/settings' },
  ];
  if (operator || mayManage(scope)) sections.push({ id: 'providers', label: t('Admin.providers'), href: operator ? '/workspace/admin' : '/workspace/settings?section=models' });
  sections.push({ id: 'connections', label: t('Settings.connectionsSection'), href: '/workspace/integrations' });
  if (policy.localCoding && mayManage(scope)) sections.push({ id: 'github', label: t('GitAccess.heading'), href: '/workspace/github' });
  if (mayManage(scope)) sections.push({ id: 'usage', label: policy.commercial ? t('Usage.heading') : t('Consumption.title'),
    href: policy.commercial ? '/workspace/settings/usage' : '/workspace/settings/consumption' });
  if (policy.organizations) sections.push({ id: 'spaces', label: t('Hub.spaces'), href: '/workspace/organizations' });
  if (operator && !policy.commercial) sections.push({ id: 'home', label: t('Portal.editor'), href: '/workspace/admin/home' });
  if (operator) sections.push({ id: 'people', label: t('Access.title'), href: '/workspace/admin?section=users' });
  if (policy.commercial && (scope.role === 'owner' || scope.role === 'personal')) sections.push({ id: 'billing', label: t('Billing.heading'), href: '/workspace/settings/billing' });
  if (!policy.commercial) sections.push({ id: 'about', label: t('Updates.about'), href: '/workspace/settings?section=about' });
  const ActiveIcon = icons[active];
  const compact = active === 'about' || active === 'connections' || active === 'usage' || active === 'tools';

  return (
    <div className="mx-auto w-full max-w-[108rem] min-w-0 px-3 pt-5 pb-4 sm:px-5 sm:pt-[22px] xl:px-9" data-slot="system-settings">
      <header className="mb-4 flex min-w-0 items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[1.65rem] font-medium tracking-[-0.035em]">{t('Settings.headline')}</h1>
          <p className="mt-1 hidden text-sm leading-6 text-muted-foreground sm:block">{t('Settings.systemIntro')}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {operator && <Badge variant="outline" className="gap-2 bg-sidebar px-2.5 py-1.5"><ShieldCheck aria-hidden="true" /><span className="sr-only min-[420px]:not-sr-only">{t('Settings.operatorBadge')}</span></Badge>}
          <Link href={help} aria-label={t('Settings.guideLink')} title={t('Settings.guideLink')} className="grid size-9 place-items-center rounded-lg hover:bg-sidebar"><CircleHelp aria-hidden="true" className="size-4" /></Link>
        </div>
      </header>
      <div className="group grid min-w-0 gap-3 min-[860px]:grid-cols-[11rem_minmax(0,1fr)] xl:grid-cols-[218px_minmax(0,1fr)] xl:gap-5" data-compact={compact || undefined}>
        <nav className="grid min-w-0 grid-cols-2 content-start gap-1 rounded-xl bg-sidebar p-1.5 min-[860px]:grid-cols-1 min-[860px]:p-2 group-data-[compact]:self-start" aria-label={t('Settings.sections')} data-slot="settings-section-navigation">
          {sections.map(({ id, label, href }) => {
            const Icon = icons[id];
            return <Link key={id} href={href} aria-current={active === id ? 'page' : undefined}
              className="flex min-h-11 min-w-0 items-center gap-1.5 rounded-lg px-1.5 py-2 text-xs [overflow-wrap:anywhere] sm:gap-2.5 sm:px-2.5 sm:text-sm leading-snug text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:-outline-offset-2 min-[860px]:min-h-[42px] aria-[current=page]:bg-card aria-[current=page]:shadow-xs aria-[current=page]:font-semibold aria-[current=page]:text-foreground">
              <Icon aria-hidden="true" className="size-[17px] shrink-0" /><span>{label}</span>
            </Link>;
          })}
        </nav>
        <section aria-labelledby="system-settings-pane-title" className="min-h-0 min-w-0 rounded-xl border border-border bg-card p-4 sm:p-5 min-[860px]:min-h-[calc(100dvh-11.5rem)] group-data-[compact]:min-h-0 xl:p-6" data-slot="settings-section-panel">
          <header className="mb-5 grid gap-2.5">
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-border bg-sidebar"><ActiveIcon aria-hidden="true" className="size-4.5" /></span>
              <div className="min-w-0">
                {eyebrow && <p className="text-[0.68rem] font-semibold tracking-wider text-muted-foreground uppercase">{eyebrow}</p>}
                <h2 id="system-settings-pane-title" className="text-lg leading-tight font-medium tracking-tight">{heading}</h2>
              </div>
            </div>
            {intro && <p className="text-sm leading-6 text-muted-foreground">{intro}</p>}
          </header>
          {children}
        </section>
      </div>
    </div>
  );
}
