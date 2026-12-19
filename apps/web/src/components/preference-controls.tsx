'use client';

import { useSyncExternalStore, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { type Theme } from '@overdot/core';
import { changeLocale, changeTheme } from '@/i18n/actions';
import { PreferenceMenu } from './preference-menu';

const systemTheme = '(prefers-color-scheme: dark)';

function subscribe(notify: () => void) {
  const media = window.matchMedia(systemTheme);
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
}

export function PreferenceControls({ theme }: { theme: Theme }) {
  const locale = useLocale();
  const t = useTranslations('Common');
  const [pending, startTransition] = useTransition();
  const systemDark = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(systemTheme).matches,
    () => false,
  );
  const dark = theme === 'dark' || (theme === 'system' && systemDark);
  return <PreferenceMenu locale={locale} language={t('language')} themeLabel={t(dark ? 'useLight' : 'useDark')}
    dark={dark} pending={pending} onLanguage={value => startTransition(() => changeLocale(value))}
    onTheme={() => startTransition(() => changeTheme(dark ? 'light' : 'dark'))} />;
}
