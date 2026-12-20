import { version } from '@/server/community-release';
import { communitySource } from '@/server/site';
import { Download, GitBranch } from 'lucide-react';
import Link from 'next/link';
import { ArrowDown, ArrowUpRight, Box, Cloud, TrainFront, Triangle } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { SiteHeader } from '@/components/site-header';
import { InstallCommand } from '@/components/install-command';
import { Button } from '@/components/ui/button';
import { readSession } from '@/server/context';
import '../landing.css';

const providers = [
  { name: 'Docker Compose', type: 'full', level: 'easy', needs: 'dockerNeeds', stack: 'stack', icon: Box },
  {
    name: 'Railway',
    type: 'guided',
    level: 'medium',
    needs: 'railwayNeeds',
    stack: 'stack',
    icon: TrainFront,
    step: 'railwayStep',
    url: 'https://docs.railway.com/templates/create',
  },
  {
    name: 'Render',
    type: 'external',
    level: 'medium',
    needs: 'renderNeeds',
    stack: 'renderStack',
    icon: Cloud,
    step: 'renderStep',
    url: 'https://render.com/docs/blueprint-spec',
  },
  {
    name: 'Vercel',
    type: 'external',
    level: 'advanced',
    needs: 'vercelNeeds',
    stack: 'webOnly',
    icon: Triangle,
    step: 'vercelStep',
    url: 'https://vercel.com/docs/monorepos',
  },
] as const;
export default async function Install() {
  const source = communitySource();
  const locale = await getLocale();
  const setup = await getTranslations('InstallationAssistant');
  const portal = await getTranslations('Portal');
  const [site, t, session] = await Promise.all([
    getTranslations('Site'),
    getTranslations('Install'),
    readSession(),
  ]);
  return (
    <div className="landing">
      <SiteHeader landing>
        <Button asChild size="sm" className="rounded-full px-4">
          <Link href={session ? '/workspace' : '/sign-in'}>{site(session ? 'workspace' : 'signIn')}</Link>
        </Button>
      </SiteHeader>
      <main id="main" tabIndex={-1} className="site-width pb-20">
        <header className="mx-auto max-w-4xl py-12 text-center lg:py-18">
          <Link href="/community" className="text-sm font-medium text-muted-foreground hover:underline">
            Overdot Community · v{version}
          </Link>
          <h1 className="mt-5 text-[clamp(2.4rem,5.6vw,5.5rem)] leading-[1.04] font-semibold tracking-[-.058em] text-balance">
            {t('title')}
          </h1>
          <p className="mx-auto mt-5 max-w-xl leading-relaxed text-pretty text-muted-foreground sm:text-lg">
            {t('intro')}
          </p>
          <Button asChild size="lg" className="mt-6 rounded-full">
            <a href={'/setup.html?lang=' + locale}>{setup('open')} <ArrowUpRight /></a>
          </Button>
        </header>
        <h2 className="mb-5 text-2xl font-semibold">{setup('full')}</h2>
        <section id="source" className="mb-8 min-w-0 scroll-mt-8 rounded-3xl bg-muted p-6 sm:p-9">
          <h2 className="text-2xl font-semibold tracking-tight">{portal('source')}</h2>
          {source ? <>
            <p className="mt-3 max-w-3xl leading-7">{portal('sourceGuide')}</p>
            <InstallCommand command={source.clone} />
            <div className="flex flex-wrap gap-3">
              <Button asChild className="rounded-full"><a href={source.archive}><Download />{portal('zip')}</a></Button>
              <Button asChild variant="outline" className="rounded-full">
                <a href={source.tree}><GitBranch />GitHub · {source.revision.slice(0, 10)}</a>
              </Button>
            </div>
          </> : <p className="mt-3 max-w-3xl leading-7">{portal('pending')}</p>}
          <Link className="mt-5 inline-flex items-center gap-2 text-sm font-semibold hover:underline" href="#docker">
            {t('local')} <ArrowDown className="size-4" aria-hidden="true" />
          </Link>
        </section>
        <div className="grid gap-5 md:grid-cols-2">
          {providers.map((p) => {
            const Icon = p.icon;
            return (
              <section key={p.name} className="flex min-w-0 flex-col gap-5 rounded-3xl border p-6 sm:p-8">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="flex items-center gap-3 text-2xl font-semibold tracking-tight">
                    <Icon aria-hidden="true" className="size-6" />
                    {p.name}
                  </h2>
                  <span className="rounded-full bg-muted px-3 py-1 text-xs font-medium">{t(p.type)}</span>
                </div>
                <dl className="grid gap-3 text-sm leading-6">
                  {(['includes', 'requirements', 'complexity'] as const).map((k) => (
                    <div key={k} className="grid items-baseline gap-x-3 lg:grid-cols-[7rem_1fr]">
                      <dt className="font-medium">{t(k)}</dt>
                      <dd className="text-muted-foreground">
                        {t(k === 'includes' ? p.stack : k === 'complexity' ? p.level : p.needs)}
                      </dd>
                    </div>
                  ))}
                </dl>
                {'url' in p ? (
                  <div className="mt-auto">
                    <p className="mb-3 text-xs font-medium text-muted-foreground">● {t('pending')}</p>
                    <details className="border-t pt-4">
                      <summary className="cursor-pointer font-semibold">{t('guide')}</summary>
                      <p className="my-3 text-sm leading-6">{t(p.step)}</p>
                      {source && <a className="mb-3 block text-sm font-medium underline underline-offset-4" href={source.tree + '/docs/deployment/' + p.name.toLowerCase() + '.md'}>{site('documentation')} · {p.name}</a>}
                      <a
                        href={p.url}
                        className="inline-flex items-center gap-1 text-sm font-medium underline underline-offset-4"
                      >
                        {t('docs')}
                        <ArrowUpRight aria-hidden="true" className="size-4" />
                      </a>
                    </details>
                  </div>
                ) : (
                  <Button asChild className="mt-auto self-start rounded-full">
                    <a href="#docker">
                      {t('local')}
                      <ArrowDown aria-hidden="true" />
                    </a>
                  </Button>
                )}
              </section>
            );
          })}
        </div>
        <p className="my-6 max-w-3xl text-sm leading-6 text-muted-foreground">{t('cost')}</p>
        <section id="docker" className="mt-12 scroll-mt-10 rounded-3xl bg-muted p-6 sm:p-10">
          <h2 className="mb-4 text-3xl font-semibold tracking-tight">{t('local')}</h2>
          <p className="max-w-3xl leading-relaxed">{t('run')}</p>
          <InstallCommand />
          <p className="max-w-3xl leading-relaxed">{t('claim')}</p>
          <p className="mt-4 max-w-3xl leading-relaxed">{portal('frontGuide')}</p>
          <Link
            className="mt-5 inline-flex items-center gap-2 font-semibold underline underline-offset-4"
            href="/docs/installation"
          >
            {site('documentation')}
            <ArrowUpRight className="size-4" aria-hidden="true" />
          </Link>
        </section>
      </main>
    </div>
  );
}
