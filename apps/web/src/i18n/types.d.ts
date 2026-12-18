import type { Locale as OverdotLocale } from '@overdot/core';
import type messages from '../messages/en.json';

declare module 'next-intl' {
  interface AppConfig {
    Locale: OverdotLocale;
    Messages: typeof messages;
  }
}
