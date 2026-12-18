import { cookies } from 'next/headers';
import { getRequestConfig } from 'next-intl/server';
import { preferenceCookies, resolvePreferences } from './preferences';

export const messages = {
  it: () => import('../messages/it.json'),
  fr: () => import('../messages/fr.json'),
  de: () => import('../messages/de.json'),
  ko: () => import('../messages/ko.json'),
  en: () => import('../messages/en.json'),
  es: () => import('../messages/es.json'),
};

export async function getPreferences() {
  const jar = await cookies();
  return resolvePreferences({
    locale: jar.get(preferenceCookies.locale)?.value,
    theme: jar.get(preferenceCookies.theme)?.value,
    timeZone: jar.get(preferenceCookies.timeZone)?.value,
  });
}

export default getRequestConfig(async () => {
  const { locale, timeZone } = await getPreferences();
  return { locale, timeZone: timeZone ?? 'UTC', messages: (await messages[locale]()).default };
});
