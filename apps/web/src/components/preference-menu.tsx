'use client';

import { DropdownMenu } from 'radix-ui';
import { Check, Languages, Moon, Sun } from 'lucide-react';
import { languageNames, languageOptions, type Locale } from '@overdot/core/locales';
import { Button } from './ui/button';

export function PreferenceMenu({ locale, language, themeLabel, dark, onLanguage, onTheme, pending }: {
  locale: Locale; language: string; themeLabel: string; dark: boolean;
  onLanguage: (language: Locale) => void; onTheme: () => void; pending?: boolean;
}) {
  return (
    <div className="flex items-center gap-0.5">
      <LanguageMenu locale={locale} language={language} pending={pending} onLanguage={onLanguage} />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-9 rounded-full"
        disabled={pending}
        aria-label={themeLabel}
        onClick={() => onTheme()}
      >
        {dark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
      </Button>
    </div>
  );
}

export function LanguageMenu({ locale, language, pending, onLanguage, fullName }: {
  locale: Locale; language: string; pending?: boolean; onLanguage: (value: Locale) => void; fullName?: boolean;
}) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="rounded-full px-2.5 text-xs"
          disabled={pending}
          data-language={locale} aria-label={`${locale.toUpperCase()} · ${language} · ${languageNames[locale]}`}
        >
          <Languages aria-hidden="true" className="max-sm:hidden" />
          <span>{fullName ? languageNames[locale] : locale.toUpperCase()}</span>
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
                  if (value !== locale) onLanguage(value);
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
  );
}
