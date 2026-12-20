import { InstallOverdot } from '@/components/pwa';
import { version } from '@/server/community-release';
import { homeForLocale } from '@overdot/core';
import { desktopCommunity, personalCommunity } from '@overdot/core/config';
import { modelControl, readHome } from '@overdot/db/workspace';
import { HardDrive } from 'lucide-react';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { getPreferences } from '@/i18n/request';
import { getDatabase } from '@/server/context';
import { AuthForm } from './auth-form';
import { Brand } from './brand';
import { WelcomeCarousel, SmallDots } from './welcome/carousel';
import { PreferenceControls } from './preference-controls';
import { ResetPassword } from './password-recovery';

export async function DesktopAccess({ mode }: { mode: 'signIn' | 'signUp' | 'recover' }) {
  const personal = personalCommunity();
  const remoteDesktop = personal && desktopCommunity();
  const claimed = await modelControl(getDatabase()).hasOperator();
  if (claimed && mode === 'signUp') redirect('/sign-in');
  if (!claimed && mode !== 'signUp') redirect('/sign-up');
  const [{ theme, locale }, t, auth, portal, home] = await Promise.all([
    getPreferences(), getTranslations('Desktop'), getTranslations('Auth'), getTranslations('Portal'), readHome(getDatabase()),
  ]);
  const content = homeForLocale(home.content, locale);
  return (
    <div className="landing flex min-h-svh flex-col">
      <header className="flex items-center justify-between px-6 py-5 sm:px-10">
        {content.name ? <strong dir="auto" className="truncate">{content.name}</strong> : <Brand />}<PreferenceControls theme={theme} />
      </header>
      <main id="main" tabIndex={-1} className="mx-auto grid w-full max-w-5xl flex-1 items-center gap-8 px-6 pb-12 sm:px-10 min-[820px]:grid-cols-2">
        <div className="mx-auto w-full max-w-sm">
          <SmallDots />
          <div className="mb-4 flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <HardDrive className="size-4" aria-hidden="true" />{t(personal ? 'personal' : 'local')} · v{version}
          </div>
          <h1 className="text-3xl font-semibold tracking-tight">{!claimed ? t('welcome') : mode === 'recover' ? portal('reset') : auth('signInTitle')}</h1>
          {mode === 'recover' ? <ResetPassword help={content.help} desktop personal={personal} /> : <>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{t(personal ? claimed ? 'personalLogin' : remoteDesktop ? 'remoteIntro' : 'personalIntro' : claimed ? 'login' : 'intro')}</p>
            <AuthForm mode={mode} desktop personal={personal && !remoteDesktop} canRemember={(personal && !remoteDesktop) || process.env.OVERDOT_REMEMBER === '1'} />
            {mode === 'signIn' && <div className="mt-4"><InstallOverdot /></div>}
          </>}
        </div>
        <WelcomeCarousel privacy={t(personal ? 'personalData' : 'privacy')} />
      </main>
    </div>
  );
}
