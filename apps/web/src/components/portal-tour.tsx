import { isPublicSite } from '@/server/site';
import { ArrowRight, ArrowUpRight, Bot, FileText, FolderOpen, MessagesSquare, Store } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { readSession } from '@/server/context';
import { FeatureGallery } from './feature-gallery';
import { Brand } from './brand';
import { SiteHeader } from './site-header';
import { Button } from './ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';

const views = { team: FolderOpen, chat: MessagesSquare, agents: Bot, store: Store };
const galleries = {
  product: ['team', 'chat', 'agents', 'store'],
  community: ['agents', 'store', 'team', 'chat'],
} as const;
const capabilities = {
  product: ['research', 'documents', 'automations', 'connections', 'github', 'coding'],
  community: ['installation', 'communityControl', 'connections', 'github'],
} as const;

export async function PortalTour({ variant }: { variant: keyof typeof galleries }) {
  const factory = await getTranslations('Factory');
  const [t, site, docs, locale, session] = await Promise.all([
    getTranslations('Tour'),
    getTranslations('Site'),
    getTranslations('ProductDocs.topic'),
    getLocale(),
    readSession(),
  ]);
  const install = await getTranslations('Install');
  const local = variant === 'community';
  const showInstall = local || isPublicSite();
  const screens = galleries[variant];
  return (
    <div className="landing">
      <SiteHeader landing>
        <Button asChild size="sm" className="rounded-full px-4">
          <Link href={session ? '/workspace' : '/sign-in'}>{site(session ? 'workspace' : 'signIn')}</Link>
        </Button>
      </SiteHeader>
      <main id="main" tabIndex={-1} className="site-width pb-16">
        <header className="mx-auto max-w-4xl py-12 text-center lg:py-18">
          <p className="mb-5 text-sm font-medium text-muted-foreground">{t(`${variant}.label`)}</p>
          <h1 className="text-[clamp(2.6rem,6.1vw,6rem)] leading-[1.03] font-semibold tracking-[-.065em] text-balance">
            {t(`${variant}.title`)}
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-pretty leading-relaxed text-muted-foreground sm:text-lg">
            {t(`${variant}.intro`)}
          </p>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <Button asChild size="lg" className="rounded-full px-5">
              <Link href={showInstall ? '/install' : session ? '/workspace' : '/sign-up'}>
                {showInstall ? t('install') : site(session ? 'open' : 'primary')} <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="rounded-full px-5">
              <Link href={local ? '/product' : '/community'}>{local ? t('compare') : site('community')}</Link>
            </Button>
          </div>
          <Link href="#features" className="mt-5 inline-block text-sm font-medium underline underline-offset-4">
            {install(local ? 'control' : 'features')}
          </Link>
        </header>
        <Tabs defaultValue={screens[0]} className="gap-5">
          <TabsList
            aria-label={t('gallery')}
            className="mx-auto h-auto! max-w-full flex-wrap rounded-2xl bg-muted p-1 sm:rounded-full"
          >
            {screens.map((key) => {
              const Icon = views[key];
              return (
                <TabsTrigger key={key} value={key} className="min-h-10 rounded-full px-3 sm:px-5">
                  <Icon aria-hidden="true" />
                  {t(`${key}.name`)}
                </TabsTrigger>
              );
            })}
          </TabsList>
          {screens.map((key) => {
            const src = `/tour/${locale}-${key}.jpg`;
            return (
              <TabsContent value={key} key={key} className="min-w-0">
                <figure className="grid items-center gap-6 overflow-hidden rounded-3xl bg-muted p-4 sm:p-8 lg:grid-cols-[1fr_2.1fr] lg:gap-10 lg:p-10">
                  <figcaption className="max-w-xl space-y-4 p-2">
                    <h2 className="text-3xl font-semibold tracking-tight text-balance lg:text-4xl">
                      {t(`${key}.title`)}
                    </h2>
                    <p className="text-pretty leading-relaxed text-muted-foreground">{t(`${key}.body`)}</p>
                    <p className="text-xs text-muted-foreground">{t('sample')}</p>
                  </figcaption>
                  <div className="overflow-hidden rounded-xl border shadow-xl shadow-black/10">
                    <Image src={src} width={1216} height={812} alt={t(`${key}.title`)} unoptimized className="w-full" />
                  </div>
                </figure>
              </TabsContent>
            );
          })}
        </Tabs>
        <section className="mt-14 grid items-center gap-6 rounded-3xl border bg-card p-6 sm:grid-cols-2 sm:p-10">
          <div className="grid gap-4">
            <h2 className="text-3xl font-semibold tracking-tight">{factory('title')}</h2>
            <p>{factory('intro')}</p>
            <Link className="underline" href={session?'/workspace/store#blueprints':'/docs/factory'}>{factory('tryIt')} ↗</Link>
          </div>
          <div className="grid gap-2">
            <code className="rounded-xl bg-muted p-4">total(100, 21)</code>
            <div className="rounded-xl bg-amber-500/10 p-4">79 → {factory('otherwise')}</div>
            <div className="rounded-xl bg-teal-500/10 p-4">121 → {factory('primary')}</div>
          </div>
        </section>
        <FeatureGallery local={local} />
        <section className="mt-20 sm:mt-28">
          <h2 className="max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
            {t(`${variant}.more`)}
          </h2>
          <div className="mt-10 grid gap-x-12 md:grid-cols-2">
            {capabilities[variant].map((key) => {
              const topic = key === 'communityControl' ? 'community' : key;
              return (
                <Link
                  key={key}
                  href={`/docs/${topic}`}
                  className="group flex items-start justify-between gap-5 border-t py-7"
                >
                  <div>
                    <h3 className="text-xl font-semibold tracking-tight group-hover:underline">
                      {docs(`${topic}.title`)}
                    </h3>
                    <p className="mt-2 leading-6 text-muted-foreground">{t(key)}</p>
                  </div>
                  <ArrowUpRight aria-hidden="true" className="size-5 shrink-0" />
                </Link>
              );
            })}
          </div>
        </section>
      </main>
      <footer className="site-width flex flex-wrap items-center justify-between gap-6 border-t py-10">
        <Brand />
        <Link className="inline-flex items-center gap-2 text-sm font-medium" href="/docs">
          <FileText aria-hidden="true" className="size-4" />
          {site('documentation')}
        </Link>
      </footer>
    </div>
  );
}
