import { InstallOverdot } from '@/components/pwa';
import type { HomeContent } from '@overdot/core';
import { ArrowRight, ArrowUpRight, Megaphone } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { BrandOrbit } from './brand-orbit';
import { BrandMark } from './brand-mark';
import { Button } from './ui/button';

export function HomePanel({ content, signedIn, invite, preview = false }: {
  content: HomeContent; signedIn?: boolean; invite?: boolean; preview?: boolean;
}) {
  const t = useTranslations();
  const Title = preview ? 'h3' : 'h1';
  const actions = [
    { href: signedIn ? '/workspace' : '/sign-in', label: signedIn ? t('Site.open') : t('Auth.signIn') },
    ...(signedIn ? [] : [{ href: '/sign-up', label: invite ? t('Portal.join') : t('Site.primary') }]),
  ];
  return (
    <div className="w-full min-w-0 @container">
      <div className={'grid min-w-0 items-center gap-7 [overflow-wrap:anywhere] ' +
        (content.design === 'plain' ? 'mx-auto max-w-3xl text-center' : '@3xl:grid-cols-[1.16fr_1fr] @3xl:gap-[6cqw]')}>
        <div className={'grid min-w-0 gap-5 ' + (content.design === 'plain' ? 'justify-items-center' : 'justify-items-start')}>
          {preview && <p className="text-sm font-semibold">{content.name || 'Overdot Community'}</p>}
          {content.notice && <div dir="auto" className="flex max-w-full items-start gap-2 rounded-xl border bg-sidebar px-4 py-3 text-start text-sm leading-6">
            <Megaphone className="mt-1 size-4 shrink-0" /><span>{content.notice}</span>
          </div>}
          <Title dir="auto" className="max-w-full text-[clamp(2rem,5.5cqw,5.3rem)] leading-[1.03] font-semibold tracking-[-.065em] text-balance">
            {content.headline || t('Site.headline') + ' ' + t('Site.headlineEnd')}
          </Title>
          <p dir="auto" className="max-w-lg text-[clamp(1rem,1.55cqw,1.25rem)] leading-relaxed whitespace-pre-line text-muted-foreground">
            {content.message || t(signedIn ? 'Site.intro' : invite ? 'Portal.inviteMessage' : 'Portal.welcome')}
          </p>
          <div className={'mt-2 flex max-w-full flex-wrap gap-2.5 ' + (content.design === 'plain' ? 'justify-center' : '')}>
            {actions.map(({ href, label }, index) => (
              <Button key={href} asChild size="lg" variant={index ? 'outline' : 'default'} className="max-w-full rounded-full whitespace-normal">
                {preview ? <span>{label}</span> : <Link href={href}>{label}{!index && <ArrowRight />}</Link>}
              </Button>
            ))}
            {!preview && <InstallOverdot />}
          </div>
          <div className="flex flex-wrap gap-4 text-sm underline-offset-4">
            {!signedIn && (preview ? <span>{t('Portal.forgot')}</span> :
              <Link href="/forgot-password" className="hover:underline">{t('Portal.forgot')}</Link>)}
            {content.help && (preview ? <span>{t('Portal.support')}</span> :
              <a data-support href={content.help} rel="noreferrer" className="inline-flex items-center gap-1 hover:underline">
                {t('Portal.support')} <ArrowUpRight className="size-4" />
              </a>)}
          </div>
        </div>
        {content.design === 'orbit' && <div className="mx-auto grid w-[50%] place-items-center @3xl:w-full" aria-hidden="true">
          <BrandMark className="horizon-bot" />
        </div>}
        {content.design === 'horizon' && <div className="mx-auto w-[70%] @3xl:w-full"><BrandOrbit mode="home" /></div>}
      </div>
    </div>
  );
}
