import { homeForLocale } from '@overdot/core';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { deploymentPolicy, singleOwner, managedCommunity } from '@overdot/core/config';
import { modelControl, readHome } from '@overdot/db/workspace';
import { BookOpen, ArrowUpRight, Pencil } from 'lucide-react';
import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { HomePanel } from '@/components/community-home';
import { SiteHeader } from '@/components/site-header';
import { getDatabase, readSession } from '@/server/context';
import { isPublicSite } from '@/server/site';
import OverviewPage from './overview/page';
import './landing.css';

export async function generateMetadata(): Promise<Metadata> {
  if (!isPublicSite()) return {};
  const t = await getTranslations('Meta');
  const url = 'https://overdot.dev/';
  return {
    alternates: { canonical: url },
    openGraph: { type: 'website', siteName: 'Overdot', title: t('title'), description: t('description'), url },
  };
}

export default async function HomePage() {
  if (singleOwner() && !await readSession()) redirect('/sign-in');
  if (isPublicSite() || deploymentPolicy().commercial) return <OverviewPage />;
  const [home, session, t, locale] = await Promise.all([readHome(getDatabase()), readSession(), getTranslations(), getLocale()]);
  const content = homeForLocale(home.content, locale);
  const operator = session && await modelControl(getDatabase()).isOperator(session.user.id);
  return (
    <div className="landing flex min-h-svh flex-col">
      <SiteHeader name={content.name} />
      <main id="main" tabIndex={-1} className="site-width flex flex-1 items-center py-10 sm:py-14">
        <HomePanel content={content} signedIn={!!session} invite={managedCommunity()} />
      </main>
      <footer className="site-width flex flex-wrap items-center justify-between gap-5 border-t py-7 text-sm">
        <nav className="flex flex-wrap gap-5" aria-label={t('Site.resources')}>
          <Link className="inline-flex items-center gap-2" href="/docs"><BookOpen className="size-4" />{t('Site.documentation')}</Link>
          {operator && <Link className="inline-flex items-center gap-2" href="/workspace/admin/home">
            <Pencil className="size-4" />{t('Portal.editor')}
          </Link>}
        </nav>
        <Link className="inline-flex items-center gap-1 text-muted-foreground hover:underline" href="/overview">
          Overdot Community <ArrowUpRight className="size-4" />
        </Link>
      </footer>
    </div>
  );
}
