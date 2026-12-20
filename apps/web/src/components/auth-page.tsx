import { InstallOverdot } from '@/components/pwa';
import { homeForLocale } from '@overdot/core';
import { deploymentPolicy, singleOwner, managedCommunity } from '@overdot/core/config';
import { readHome } from '@overdot/db/workspace';
import { redirect } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { getDatabase, readSession } from '@/server/context';
import { DesktopAccess } from './desktop-access';
import { AuthForm } from './auth-form';
import { WelcomeCarousel, SmallDots } from './welcome/carousel';
import { ResetPassword } from './password-recovery';
import { SiteHeader } from './site-header';
import '../app/landing.css';

export async function AuthPage({ mode }: { mode: 'signIn' | 'signUp' | 'recover' }) {
  if (await readSession()) redirect('/workspace');
  if (singleOwner()) return <DesktopAccess mode={mode} />;
  const [t, portal, page] = await Promise.all([
    getTranslations('Auth'),
    getTranslations('Portal'),
    deploymentPolicy().commercial ? null : readHome(getDatabase()),
  ]);
  const content = page && homeForLocale(page.content, await getLocale());
  const signingUp = mode === 'signUp';
  return (
    <div className="landing auth-landing">
      <SiteHeader name={content?.name} />
      <main id="main" tabIndex={-1} className="site-width auth-main">
        <div className="auth-content">
          <SmallDots />
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            {mode === 'recover' ? portal('reset') : t(signingUp ? 'signUpTitle' : 'signInTitle')}
          </h1>
          {mode === 'recover' ? <ResetPassword help={content?.help} /> : (
            <>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                {t(signingUp ? 'signUpText' : 'signInText')}
              </p>
              <AuthForm mode={mode} invite={signingUp && managedCommunity()} />
              {mode === 'signIn' && <div className="mt-4"><InstallOverdot /></div>}
            </>
          )}
        </div>
        <WelcomeCarousel />
      </main>
    </div>
  );
}
