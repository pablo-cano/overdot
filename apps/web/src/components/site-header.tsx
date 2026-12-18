import { cn } from '@/lib/utils';
import { communityRepository, isPublicSite } from '@/server/site';
import { ArrowUpRight, BookOpen, Clock3, GitBranch, Newspaper, Store } from 'lucide-react';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { getPreferences } from '@/i18n/request';
import { Button } from './ui/button';
import { Brand } from './brand';
import { PreferenceControls } from './preference-controls';

export async function SiteHeader({ children, landing = false, name }: { children?: ReactNode; landing?: boolean; name?: string }) {
  const website = isPublicSite();
  const repository = website && communityRepository();
  const [{ theme }, t, publicSite] = await Promise.all([getPreferences(), getTranslations('Site'), getTranslations('PublicSite')]);
  return (
    <header className={landing ? undefined : 'border-b border-border bg-background'}>
      <div
        className={
          landing || website
            ? cn('flex min-h-17 flex-wrap max-lg:pt-3 items-center justify-between gap-1 sm:min-h-20',
              website
                ? 'mx-auto w-[min(86%,88rem)] max-[1001px]:w-[90%] max-[460px]:w-[calc(100%-1.5rem)] max-[460px]:[&>a]:gap-1 max-[460px]:[&>a]:text-lg max-[460px]:[&>a>svg]:size-6'
                : 'site-width')
            : 'mx-auto flex min-h-17 max-w-300 items-center justify-between gap-1 px-4 max-[375px]:[&>a>span]:hidden sm:px-8'
        }
      >
        {name ? <Link href="/" dir="auto" className="min-w-0 truncate text-lg font-semibold tracking-tight">{name}</Link> : <Brand />}
        {(landing || website) && (
          <nav
            aria-label={t('resources')}
            className="flex flex-wrap items-center gap-2 text-sm font-medium max-[380px]:gap-1 max-lg:order-last max-lg:w-full max-lg:justify-center max-lg:border-t max-lg:py-1 max-sm:text-xs sm:gap-3 lg:ms-4 lg:gap-3 xl:ms-6 xl:gap-5"
          >
            {website && <Link
              className="flex items-center gap-1 max-sm:size-8 max-sm:justify-center"
              href="/store"
              title={t('store')}
            >
              <Store className="size-4 sm:hidden" aria-hidden="true" />
              <span className="max-sm:sr-only">{t('store')}</span>
            </Link>}
            <Link href="/product">{t('product')}</Link>
            <Link href="/community" className={website ? 'max-[420px]:hidden' : undefined}>{t('community')}</Link>
            <Link
              className="flex items-center gap-1.5 max-sm:size-8 max-sm:justify-center"
              href="/docs"
              title={t('documentation')}
            >
              <BookOpen className="size-4 sm:hidden" aria-hidden="true" />
              <span className="max-sm:sr-only">{t('documentation')}</span>
              <ArrowUpRight aria-hidden="true" className="hidden size-3.5 sm:block" />
            </Link>
            {website && <>
              <Link href="/news" className="flex items-center max-xl:size-8 max-xl:justify-center" title={publicSite('news')}>
                <Newspaper className="size-4 xl:hidden" aria-hidden="true" />
                <span className="max-xl:sr-only">{publicSite('news')}</span>
              </Link>
              <Link href="/#faq">{publicSite('shortFaq')}</Link>
              <a href={repository || '/install#source'} title={repository ? 'GitHub' : publicSite('pending')}
                className="inline-flex min-h-9 items-center gap-1 max-[360px]:text-[0.7rem]">
                <GitBranch aria-hidden="true" className="hidden size-4 sm:block" />
                GitHub
                {repository ? <ArrowUpRight aria-hidden="true" className="size-3.5" /> :
                  <>
                    <Clock3 aria-hidden="true" className="size-3 text-muted-foreground min-[840px]:max-lg:hidden xl:hidden" />
                    <span className="rounded-full bg-sidebar px-2 py-1 text-xs text-muted-foreground max-[840px]:sr-only lg:max-xl:sr-only">
                      {publicSite('soon')}
                    </span>
                  </>}
              </a>
            </>}
          </nav>
        )}
        <div className="flex shrink-0 items-center gap-1 sm:gap-3 lg:ms-auto">
          <PreferenceControls theme={theme} />
          {website ? <Button asChild size="sm" className="rounded-full">
            <Link href="/install#source">{t('installation')}</Link>
          </Button> : children}
        </div>
      </div>
    </header>
  );
}
