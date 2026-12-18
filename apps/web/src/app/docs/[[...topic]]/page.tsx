import { isPublicSite } from '@/server/site';
import { deploymentPolicy } from '@overdot/core/config';
import { readSession } from '@/server/context';
import {
  ArrowUpRight,
  ArrowRight,
  ArrowLeft,
  ChevronRight,
  BookOpen,
  Download,
  Info,
  Layers,
  Brain,
  Earth,
  CalendarClock,
  Users,
  Settings2,
} from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { ExampleMap } from '@/components/context-map/example';
import { PrivateBetaGuide } from '@/components/private-beta-guide';
import { SiteHeader } from '@/components/site-header';
import { Button } from '@/components/ui/button';
import {
  chapters,
  guides,
  illustration,
  related,
  sections,
  topics,
  type Topic,
} from '@/components/guide-topics';
import { GuideNavigation } from '@/components/guide-controls';
import { GuideScreenshot } from '@/components/guide-screenshot';
import openapi from '../../../../public/guide/openapi.json';

const icons = {
  start: Layers,
  learning: Brain,
  web: Earth,
  routines: CalendarClock,
  collaboration: Users,
  system: Settings2,
};
const steps = ['first', 'second', 'third'] as const;
const path = (key: Topic) => `/docs/${key}`;

async function Sample({ topic }: { topic: Topic }) {
  const [locale, t] = await Promise.all([getLocale(), getTranslations('ProductDocs.book')]);
  const install = await getTranslations('Tour');
  const memory = topic === 'import' || topic === 'consolidation';
  const file = memory ? `/guide/${locale}/memory.json` : topic === 'api' ? '/guide/openapi.json' : undefined;
  const examples: Partial<Record<Topic, string>> = {
    events: 'POST /api/events\nAuthorization: Bearer <KEY>\nIdempotency-Key: <UUID>\nContent-Type: application/json\n\n{"status":"paid","amount":75}',
    api: JSON.stringify(openapi, null, 2),
    browser: 'https://quotes.toscrape.com/js/',
    vault: 'https://quotes.toscrape.com/login',
    installation: 'node deployment/community/install.mjs install "$HOME/.overdot-community" overdot_local 3230',
  };
  const code = examples[topic];
  if (!file && !code) return null;
  return (
    <aside className="my-4 min-w-0 space-y-3 rounded-xl bg-muted p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <strong>{t('example')}</strong>
        {topic === 'installation' && <Button asChild size="sm" variant="outline"><Link href="/install">{install('install')}</Link></Button>}
        {file && (
          <Button asChild size="sm" variant="outline">
            <a href={file} download>
              <Download aria-hidden="true" />
              {t('download')} · JSON
            </a>
          </Button>
        )}
      </div>
      {topic === 'events' && <p className="leading-6">{t('sampleHelp')}</p>}
      {code && (
        <pre
          dir="ltr"
          className="max-w-full overflow-auto rounded-lg bg-card p-3 font-mono text-xs leading-5 whitespace-pre-wrap [overflow-wrap:anywhere]"
        >
          {code}
        </pre>
      )}
    </aside>
  );
}

async function Overview() {
  const t = await getTranslations('ProductDocs');
  return (
    <>
      <div className="grid items-center gap-5 rounded-2xl bg-muted p-5 sm:grid-cols-2 sm:p-7">
        <div className="space-y-4">
          <h2 className="text-xl font-semibold">{t('book.quickTitle')}</h2>
          <p className="max-w-prose text-sm leading-6">{t('book.quick')}</p>
          <Button asChild>
            <Link href="/docs/projects">
              {t('book.startHere')}
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        </div>
        <GuideScreenshot name="workspace" compact />
      </div>
      {sections.map((section) => {
        const Icon = icons[section];
        return (
          <section key={section} className="space-y-4" aria-labelledby={'chapter-' + section}>
            <h2
              id={'chapter-' + section}
              className="flex items-center gap-2 text-xl font-semibold tracking-tight"
            >
              <Icon aria-hidden="true" className="size-5 shrink-0" />
              {t(`book.${section}`)}
            </h2>
            <ul className="grid gap-3 sm:grid-cols-2">
              {chapters[section].map((topic) => (
                <li key={topic}>
                  <Link
                    prefetch={false}
                    href={path(topic)}
                    className="group block h-full rounded-xl border bg-card p-4 transition-colors hover:border-foreground/50"
                  >
                    <strong className="flex justify-between gap-2 text-base font-semibold">
                      {t(`topic.${topic}.title`)}
                      <ArrowUpRight aria-hidden="true" className="mt-1 size-4 shrink-0" />
                    </strong>
                    <p className="mt-2 text-sm leading-6 text-muted-foreground">
                      {t(`topic.${topic}.summary`)}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}

async function InstallationAccess() {
  const t = await getTranslations('Portal');
  return <section className="grid gap-3 text-sm leading-6">
    <h2 className="text-xl font-semibold">{t('editor')}</h2>
    <p>{t('frontGuide')}</p>
    <h2 className="mt-2 text-xl font-semibold">{t('recovery')}</h2>
    <p>{t('kitGuide')}</p>
    <p>{t('noCode')}</p>
    <code className="rounded-lg bg-muted p-3 [overflow-wrap:anywhere]">{'node deployment/community/install.mjs recover "$HOME/.overdot-community"'}</code>
  </section>;
}

async function Guide({ topic }: { topic: Topic }) {
  const hub = await getTranslations('Hub');
  const [t, store, session] = await Promise.all([
    getTranslations('ProductDocs'),
    getTranslations('Exchange'),
    readSession(),
  ]);
  const idx = topics.indexOf(topic),
    prev = topics[idx - 1],
    next = topics[idx + 1],
    others = related[topic] ?? [];

  return (
    <>
      {topic === 'beta' ? (
        <PrivateBetaGuide />
      ) : (
        <>
          <section aria-labelledby="guide-steps" className="min-w-0 border-t pt-6">
            <h2 id="guide-steps" className="scroll-mt-8 text-2xl font-semibold tracking-tight">
              {t('book.steps')}
            </h2>
            <ol className="mt-6 grid gap-6">
              {steps.map((step, i) => {
                const shot = illustration(topic, i + 1);
                return (
                  <li key={step} className="min-w-0">
                    <div className="flex items-start gap-3 sm:gap-4">
                      <span
                        aria-hidden="true"
                        className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-sm font-semibold text-primary-foreground"
                      >
                        {i + 1}
                      </span>
                      <p className="max-w-prose text-base leading-7">{t(`topic.${topic}.${step}`)}</p>
                    </div>
                    <div className="min-w-0 sm:ml-11">
                      {i === (topic === 'events' || topic === 'installation' ? 1 : 0) && (
                        <Sample topic={topic} />
                      )}
                      {shot && <GuideScreenshot name={shot} />}
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
          {topic === 'map' && <ExampleMap />}
          {topic === 'installation' && <InstallationAccess />}
          <aside className="flex gap-3 rounded-xl border bg-muted/50 p-4 text-sm leading-6">
            <Info aria-hidden="true" className="mt-1 size-4 shrink-0" />
            <div>
              <h2 className="font-semibold">{t('book.tip')}</h2>
              <p className="mt-1">{t(`topic.${topic}.limit`)}</p>
            </div>
          </aside>
          {topic === 'store' && (
            <>
              <Button asChild>
                <Link href={isPublicSite() ? '/store' : session ? '/workspace/store' : '/sign-in?listing=store'}>
                  {store(isPublicSite() ? 'publicTitle' : 'myStore')} <ArrowUpRight />
                </Link>
              </Button>
              <p className="max-w-prose leading-7 text-muted-foreground">{hub('packGuide')}</p>
              <p className="max-w-prose leading-7 text-muted-foreground">{hub('referenceGuide')}</p>
              {(['publish', 'safety', 'review', 'versions'] as const).map((item) => (
                <section key={item} className="max-w-prose space-y-2">
                  <h2 className="text-xl font-semibold">{store(`${item}Title`)}</h2>
                  <p className="leading-7 text-muted-foreground">{store(`${item}Body`)}</p>
                </section>
              ))}
            </>
          )}
        </>
      )}
      {others.length > 0 && (
        <section>
          <h2 className="text-base font-semibold">{t('book.related')}</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {others.map((item) => (
              <Link
                key={item}
                prefetch={false}
                href={path(item)}
                className="rounded-lg border px-3 py-2 text-sm hover:bg-muted"
              >
                {t(`topic.${item}.title`)}
              </Link>
            ))}
          </div>
        </section>
      )}
      <footer className="grid gap-3 border-t pt-6 sm:grid-cols-2">
        {prev && (
          <Link href={path(prev)} prefetch={false} className="grid gap-1 text-sm font-semibold">
            <span className="flex items-center gap-1 text-xs font-normal text-muted-foreground">
              <ArrowLeft className="size-4" aria-hidden="true" />
              {t('book.back')}
            </span>
            {t(`topic.${prev}.title`)}
          </Link>
        )}
        {next && (
          <Link
            href={path(next)}
            prefetch={false}
            className="grid gap-1 text-sm font-semibold sm:col-start-2 sm:text-right"
          >
            <span className="flex items-center gap-1 text-xs font-normal text-muted-foreground sm:justify-end">
              {t('book.next')}
              <ArrowRight className="size-4" aria-hidden="true" />
            </span>
            {t(`topic.${next}.title`)}
          </Link>
        )}
      </footer>
    </>
  );
}

export default async function ProductDocs({ params }: { params: Promise<{ topic?: string[] }> }) {
  const [{ topic }, t, site, session] = await Promise.all([
    params,
    getTranslations('ProductDocs'),
    getTranslations('Site'),
    readSession(),
  ]);
  const key = topic ? topics.find((value) => topic.length === 1 && value === topic[0]) : undefined;
  if (topic && !key) notFound();
  const policy = deploymentPolicy();
  const available =
    key && !isPublicSite() &&
    !(key === 'cloud' && !policy.commercial) &&
    !(key === 'teams' && !policy.organizations) &&
    !(key === 'coding' && !policy.localCoding);
  const chapter = key
    ? sections.find((section) => (chapters[section] as readonly Topic[]).includes(key))
    : undefined;
  return (
    <>
      <SiteHeader>
        <Button asChild size="sm" variant="outline">
          <Link href={session ? '/workspace' : '/sign-in'}>{site(session ? 'workspace' : 'signIn')}</Link>
        </Button>
      </SiteHeader>
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto grid max-w-300 grid-cols-[minmax(0,1fr)] items-start gap-8 px-4 pb-14 pt-6 [overflow-wrap:anywhere] sm:px-7 sm:pt-10 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-12"
      >
        <GuideNavigation current={key} />
        <article className="min-w-0 space-y-8">
          <header className="space-y-4">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
              <BookOpen className="size-4" aria-hidden="true" />
              {key ? (
                <Link href="/docs" className="hover:underline">
                  {t('index')}
                </Link>
              ) : (
                site('label')
              )}
              {chapter && (
                <>
                  <ChevronRight aria-hidden="true" className="size-4" />
                  {t(`book.${chapter}`)}
                </>
              )}
            </div>
            <h1 className="text-balance text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
              {key ? t(`topic.${key}.title`) : t('index')}
            </h1>
            <p className="max-w-prose text-base leading-7 text-muted-foreground sm:text-lg">
              {key ? t(`topic.${key}.summary`) : t('book.intro')}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {key && available && (
                <Button asChild>
                  <Link prefetch={false} href={guides[key].path}>
                    {t('book.open')}
                    <ArrowUpRight aria-hidden="true" />
                  </Link>
                </Button>
              )}
              <Button asChild variant="outline" className="lg:hidden">
                <a href="#docs-list">{t('book.search')}</a>
              </Button>
            </div>
          </header>
          {key ? <Guide topic={key} /> : <Overview />}
        </article>
      </main>
    </>
  );
}
