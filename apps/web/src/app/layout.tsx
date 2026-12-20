import { desktopCommunity } from '@overdot/core/config';
import { isPublicSite } from '@/server/site';
import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { PublicMotion } from '@/components/public-shell';
import { PwaConnection } from '@/components/pwa';
import { getPreferences } from '@/i18n/request';
import '@fontsource-variable/inter/wght.css';
import './globals.css';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Meta');
  return {
    description: t('description'),
    manifest: isPublicSite() || desktopCommunity() ? undefined : '/manifest.webmanifest?lang=' + (await getPreferences()).locale,
    icons: {
      icon: [
        { url: '/favicon.ico', type: 'image/x-icon', sizes: '16x16 32x32 48x48' },
        { url: '/icon.svg', type: 'image/svg+xml', sizes: 'any' },
      ],
      apple: '/overdot-192.png',
    },
  };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const { locale, theme } = await getPreferences();
  const t = await getTranslations('Common');
  const meta = await getTranslations('Meta');
  return (
    <html lang={locale} data-theme={theme}>
      <head><title>{meta('title')}</title></head>
      <body>
        <NextIntlClientProvider>
          <a href="#main" className="sr-only z-50 focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:rounded-lg focus:bg-primary focus:p-3 focus:text-primary-foreground">{t('skip')}</a>
          {isPublicSite() ? (
            <div className="public-site">
              {children}
              <PublicMotion />
            </div>
          ) : desktopCommunity() ? children : <PwaConnection>{children}</PwaConnection>}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
