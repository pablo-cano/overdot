import { z } from 'zod';
import { localeSchema, type Locale } from './locales';

export const homeLimits = { name: 52, headline: 100, message: 420, notice: 180, help: 320 } as const;

const text = (max: number) => z.string().trim().max(max).refine((value) =>
  !Array.from(value).some((char) => char.charCodeAt(0) < 32 && char !== '\n'));
export const homeSchema = z.strictObject({
  name: text(homeLimits.name),
  headline: text(homeLimits.headline),
  message: text(homeLimits.message),
  notice: text(homeLimits.notice),
  help: text(homeLimits.help).refine((value) => {
    if (!value) return true;
    if (!/^https:\/\/[^/]/u.test(value) || /[\s\\]/u.test(value) || !URL.canParse(value)) return false;
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  }),
  design: z.enum(['orbit', 'horizon', 'plain']),
});

export const storedHomeSchema = homeSchema.extend({
  translations: z.partialRecord(localeSchema, homeSchema).optional(),
});

export type StoredHome = z.infer<typeof storedHomeSchema>;

export function homeForLocale({ translations, ...shared }: StoredHome, language: Locale): HomeContent {
  return translations?.[language] ?? shared;
}

export const homeUpdateSchema = z.strictObject({
  revision: z.int().nonnegative(),
  content: storedHomeSchema,
});

export type HomeContent = z.infer<typeof homeSchema>;
export type HomeUpdate = z.infer<typeof homeUpdateSchema>;
export const defaultHome: HomeContent = { name: '', headline: '', message: '', notice: '', help: '', design: 'orbit' };
export const passwordSchema = z.string().min(12).max(128);
export const recoverySchema = z.strictObject({
  email: z.email().max(254).toLowerCase(),
  code: z.string().trim().regex(/^[A-Za-z0-9_-]{43}$/u),
  password: passwordSchema,
});
