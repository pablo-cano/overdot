'use client';

import { useSyncExternalStore, useTransition } from 'react';
import { DropdownMenu } from 'radix-ui';
import { Check, Languages, Moon, Sun } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { languageNames, languageOptions, type Theme } from '@overdot/core';
import { changeLocale, changeTheme } from '@/i18n/actions';
import { Button } from './ui/button';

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
  return (
    <div className="flex items-center gap-0.5">
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="rounded-full px-2.5 text-xs"
            disabled={pending}
            aria-label={`${locale.toUpperCase()} · ${t('language')} · ${languageNames[locale]}`}
          >
            <Languages aria-hidden="true" className="max-sm:hidden" />
            <span>{locale.toUpperCase()}</span>
          </Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            className="z-[100] min-w-44 rounded-2xl border bg-popover p-1.5 text-sm text-popover-foreground shadow-lg"
            align="end"
            sideOffset={6}
            collisionPadding={8}
          >
            <DropdownMenu.RadioGroup value={locale}>
              {languageOptions.map(({ value, label }) => (
                <DropdownMenu.RadioItem
                  key={value}
                  value={value}
                  lang={value}
                  className="flex min-h-10 cursor-pointer items-center justify-between gap-6 rounded-xl px-3 outline-none data-highlighted:bg-muted data-[state=checked]:font-semibold"
                  onSelect={() => {
                    if (value !== locale) startTransition(() => changeLocale(value));
                  }}
                >
                  {label}
                  <DropdownMenu.ItemIndicator>
                    <Check className="size-4" aria-hidden="true" />
                  </DropdownMenu.ItemIndicator>
                </DropdownMenu.RadioItem>
              ))}
            </DropdownMenu.RadioGroup>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-9 rounded-full"
        disabled={pending}
        aria-label={t(dark ? 'useLight' : 'useDark')}
        onClick={() => startTransition(() => changeTheme(dark ? 'light' : 'dark'))}
      >
        {dark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
      </Button>
    </div>
  );
}
