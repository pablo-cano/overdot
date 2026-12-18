import { isPublicSite } from '@/server/site';
import { cast } from '@/lib/public-avatars';
import { PublicQuestions } from '@/components/public-shell';
import { ExampleMap } from '@/components/context-map/example';
import { Network, CodeXml, Plug, ArrowDown, ArrowRight, ArrowUpRight, BookOpen, Layers3, Orbit, Workflow } from 'lucide-react';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { DEFAULT_AVATAR_SETTINGS, type AgentAppearance } from '@overdot/core/appearance';
import { AgentAvatar } from '@/components/agent-avatar';
import { Brand, BrandMark } from '@/components/brand';
import { SiteHeader } from '@/components/site-header';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { readSession } from '@/server/context';
import '../landing.css';

const examples = [
  { id: 'research', icon: Orbit, shape: 'sphere', expression: 'curious' },
  { id: 'documents', icon: Layers3, shape: 'squircle', expression: 'happy' },
  { id: 'automations', icon: Workflow, shape: 'cloud', expression: 'attentive' },
  { id: 'coding', icon: CodeXml, shape: 'sphere', expression: 'attentive' },
  { id: 'connections', icon: Plug, shape: 'squircle', expression: 'curious' },
] as const;

export default async function OverviewPage() {
  const website = isPublicSite();
  const publicSite = await getTranslations('PublicSite');
  const tour = await getTranslations('Tour');
  const [t, session, f, map] = await Promise.all([
    getTranslations('Site'), readSession(), getTranslations('Focus'), getTranslations('ContextMap'),
  ]);
  return (
    <div className="landing">
      <SiteHeader landing>
        <Button asChild size="sm" className="rounded-full px-4">
          <Link href={session ? '/workspace' : '/sign-in'}>{t(session ? 'workspace' : 'signIn')}</Link>
        </Button>
      </SiteHeader>
      <main id="main" tabIndex={-1}>
        <section className="horizon" aria-labelledby="landing-title">
          <div className="site-width horizon-copy">
            <h1 id="landing-title">
              {t('headline')} <br />
              {t('headlineEnd')}
            </h1>
            <p>{t('intro')}</p>
            <div className="mt-7 flex flex-wrap items-center gap-x-3 gap-y-2 sm:mt-9">
              <Button asChild size="lg" className="rounded-full px-6 font-medium">
                <Link href={website ? '/install' : session ? '/workspace' : '/sign-up'}>
                  {website ? tour('install') : t(session ? 'open' : 'primary')}
                  <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="rounded-full px-5 font-medium">
                <a href="#context-map"><Network aria-hidden="true" />{map('try')}</a>
              </Button>
              <Button asChild size="lg" variant="ghost" className="rounded-full px-4 font-medium">
                <a href="#examples">
                  {t('explore')}
                  <ArrowDown aria-hidden="true" />
                </a>
              </Button>
            </div>
          </div>
          <div className="horizon-scene" aria-hidden="true">
            <BrandMark className="horizon-bot" />
          </div>
        </section>
        <section id="context-map" className="site-width scroll-mt-5 border-t py-12 sm:py-16" aria-labelledby="map-heading">
          <div className="mb-7 flex flex-wrap items-end justify-between gap-5">
            <div className="max-w-2xl">
              <h2 id="map-heading" className="text-3xl font-semibold tracking-[-0.05em] text-balance sm:text-[2.6rem]">
                {map('headline')}
              </h2>
              <p className="mt-3 leading-7 text-muted-foreground">{map('pitch')}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="ghost" asChild className="rounded-full">
                <Link href="/docs/map"><BookOpen aria-hidden="true" />{t('guide')}</Link>
              </Button>
              <Button asChild className="rounded-full">
                <Link href={website ? '/install' : session ? '/workspace/map' : '/sign-up'}>{website ? tour('install') : map('own')}<ArrowUpRight aria-hidden="true" /></Link>
              </Button>
            </div>
          </div>
          <ExampleMap />
        </section>
        <section id="examples" className="site-width landing-examples" aria-labelledby="example-heading">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 id="example-heading" className="text-3xl font-semibold tracking-[-0.05em] text-balance sm:text-[2.6rem]">
              {t('examples')}
            </h2>
            <Link href="/product" className="inline-flex items-center gap-2 text-sm font-medium hover:underline">
              {t('capabilities')} <ArrowUpRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
          <Tabs defaultValue="research" className="mt-7 gap-6">
            <TabsList
              aria-label={t('examples')}
              className="grid h-auto! w-full grid-cols-6 min-[780px]:grid-cols-5 gap-1 rounded-2xl bg-sidebar p-1.5 min-[780px]:w-fit min-[780px]:rounded-full"
            >
              {examples.map(({ id, icon: Icon }) => (
                <TabsTrigger
                  key={id}
                  value={id}
                  className="max-[780px]:col-span-2 max-[780px]:[&:nth-last-child(-n+2)]:col-span-3 h-auto min-h-11 flex-col gap-2 rounded-xl px-1 text-[0.8rem] leading-tight whitespace-normal [overflow-wrap:anywhere] min-[780px]:flex-row min-[780px]:rounded-full min-[780px]:px-3 min-[780px]:text-sm lg:px-5"
                >
                  <Icon aria-hidden="true" />
                  {t(`example.${id}.tab`)}
                </TabsTrigger>
              ))}
            </TabsList>
            {examples.map(({ id, shape, expression }) => {
              const appearance: AgentAppearance = website ? cast[id].poses[0] : {
                shape,
                color: '#171719',
                settings: { ...DEFAULT_AVATAR_SETTINGS, expression },
              };
              return (
                <TabsContent key={id} value={id} className="example-panel">
                  <div className="max-w-110">
                    <h3 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
                      {t(`example.${id}.title`)}
                    </h3>
                    <p className="mt-3 leading-7 text-muted-foreground">{t(`example.${id}.body`)}</p>
                    <Link
                      href={`/docs/${id}`}
                      className="mt-5 inline-flex items-center gap-2 text-sm font-medium underline-offset-4 hover:underline"
                    >
                      <BookOpen aria-hidden="true" className="size-4" />
                      {t('guide')}
                    </Link>
                  </div>
                  <div className="example-conversation text-sm leading-6">
                    <p className="ms-auto w-fit max-w-[90%] rounded-[1.25rem] rounded-br-sm bg-primary px-4 py-2.5 text-primary-foreground">
                      {t(`example.${id}.prompt`)}
                    </p>
                    <div className="mt-5 flex items-start gap-2">
                      <AgentAvatar agentId={id} appearance={appearance} className="size-11 rounded-full bg-white" />
                      <p className="min-w-0 pt-2">{t(`example.${id}.reply`)}</p>
                    </div>
                  </div>
                </TabsContent>
              );
            })}
          </Tabs>
        </section>
        <section className="site-width border-t py-14 sm:py-20" aria-labelledby="team-example">
          <h2 id="team-example" className="text-3xl font-semibold tracking-[-0.05em] text-balance sm:text-[2.6rem]">
            {f('handoff')}
          </h2>
          <p className="mt-4 max-w-xl leading-7 text-muted-foreground">{f('handoffIntro')}</p>
          <ol className="mt-10 grid gap-8 sm:grid-cols-3">
            {(['analyst', 'reviewer', 'lead'] as const).map((role, i) => (
              <li key={role} className="min-w-0">
                <div className="mb-4 flex items-center gap-4">
                  <AgentAvatar
                    agentId={role}
                    appearance={{
                      shape: examples[i]!.shape,
                      color: website ? cast[examples[i]!.id].poses[0].color : '#171719',
                      settings: { ...DEFAULT_AVATAR_SETTINGS, expression: examples[i]!.expression },
                    }}
                    className="size-16 rounded-full bg-white"
                  />
                  <div className="h-px grow bg-border" />
                  <span className="font-mono text-sm text-muted-foreground">{String(i + 1).padStart(2, '0')}</span>
                </div>
                <h3 className="text-xl font-semibold tracking-tight">{f(role)}</h3>
                <p className="mt-2 leading-7 text-muted-foreground">{f(`${role}Body`)}</p>
              </li>
            ))}
          </ol>
        </section>
        {website && <PublicQuestions />}
      </main>
      <footer className="site-width flex flex-wrap items-center justify-between gap-6 border-t py-8">
        <Brand />
        <nav className="flex flex-wrap gap-x-6 gap-y-3 text-sm text-muted-foreground" aria-label={t('footer')}>
          <Link href="/docs/agents">{t('agents')}</Link>
          <Link href="/docs/installation">{t('installation')}</Link>
          <Link href="/community">{t('community')}</Link>
          {website ? <a href="#faq">{publicSite('faq')}</a> : <Link href="/docs/cloud">{t('cloud')}</Link>}
        </nav>
      </footer>
    </div>
  );
}
