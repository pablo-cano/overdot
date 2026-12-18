'use server';

import { isTimeZone, localeSchema, themeSchema } from '@overdot/core';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { preferenceCookies } from './preferences';

const options = { path: '/', httpOnly: true, sameSite: 'lax' as const, maxAge: 60 * 60 * 24 * 365 };

export async function changeLocale(value: unknown) {
  const locale = localeSchema.safeParse(value);
  if (locale.success) (await cookies()).set(preferenceCookies.locale, locale.data, options);
}

export async function changeTheme(value: unknown) {
  const theme = themeSchema.safeParse(value);
  if (theme.success) (await cookies()).set(preferenceCookies.theme, theme.data, options);
}

const preferenceSchema = z.strictObject({ locale: localeSchema, theme: themeSchema, timeZone: z.string().trim().refine((value) => value === '' || isTimeZone(value)) });

export async function savePreferences(values: unknown) {
  const parsed = preferenceSchema.safeParse(values);
  if (!parsed.success) return false;
  const { locale, theme, timeZone } = parsed.data;
  const jar = await cookies();
  jar.set(preferenceCookies.locale, locale, options);
  jar.set(preferenceCookies.theme, theme, options);
  jar.set(preferenceCookies.timeZone, timeZone, { ...options, maxAge: timeZone ? options.maxAge : 0 });
  return true;
}
