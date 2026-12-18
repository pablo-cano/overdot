import { type Locale, type Theme, isTimeZone, localeSchema, themeSchema } from '@overdot/core';

export const preferenceCookies = { locale: 'overdot_locale', theme: 'overdot_theme', timeZone: 'overdot_timezone' } as const;

export type Preferences = { locale: Locale; theme: Theme; timeZone?: string };

export function resolvePreferences(values: Record<keyof Preferences, string | undefined>): Preferences {
  const { timeZone } = values;
  return {
    locale: localeSchema.safeParse(values.locale).data ?? 'en',
    theme: themeSchema.safeParse(values.theme).data ?? 'system',
    timeZone: timeZone && isTimeZone(timeZone) ? timeZone : undefined,
  };
}
