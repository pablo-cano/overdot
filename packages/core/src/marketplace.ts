import { z } from 'zod';
import type { Recipe } from './studio';

const field = (max: number, min = 1) =>
  z
    .string()
    .trim()
    .min(min)
    .max(max)
    .refine((v) => !v.includes('\0'));
const privacy = z
  .url({ protocol: /^https$/u })
  .max(512)
  .refine((value) => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return (
      !url.password &&
      !url.username &&
      !url.port &&
      !url.search &&
      !url.hash &&
      /^[a-z0-9.-]+\.[a-z]{2,}$/iu.test(url.hostname)
    );
  });
export const listingSchema = z.strictObject({
  author: field(60, 2).refine((name) => !/(overdot|[<>@/\\])/iu.test(name.normalize('NFKC'))),
  summary: field(240, 15),
  example: field(600, 12),
  privacy: privacy.optional(),
});
export type Listing = z.infer<typeof listingSchema>;
export const reviewAction = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('submit'),
    series: z.uuid(),
    revision: z.int().positive(),
    listing: listingSchema,
    rights: z.literal(true),
  }),
  z.strictObject({ action: z.literal('grantReviewer'), email: z.email().max(254), confirmed: z.literal(true) }),
  z.strictObject({ action: z.literal('revokeReviewer'), id: z.uuid() }),
  z.strictObject({ action: z.literal('retract'), id: z.uuid() }),
  z.strictObject({
    action: z.literal('approve'),
    id: z.uuid(),
    identity: z.literal(true),
    tested: z.literal(true),
    privacy: z.literal(true),
  }),
  z.strictObject({ action: z.literal('return'), id: z.uuid(), note: field(600, 5) }),
  z.strictObject({ action: z.literal('remove'), id: z.uuid(), note: field(600, 5) }),
]);
export type ReviewAction = z.infer<typeof reviewAction>;
export type Submission = {
  id: string;
  series: string;
  revision: number;
  state: 'pending' | 'approved' | 'returned' | 'withdrawn';
  note: string | null;
};
export type ReviewItem = Submission & {
  recipe: Recipe;
  listing: Listing;
  contact: string;
  verified: boolean;
  submitted: string;
  independent: boolean;
};
export function publicIssue(recipe: Recipe, listing?: Listing) {
  if (recipe.kind === 'mcp' && recipe.profile !== 'open-meteo') return 'unsupported';
  if ((recipe.kind === 'mcp' || recipe.kind === 'reference') && listing && !listing.privacy) return 'policy';
  if ('instructions' in recipe && !recipe.instructions.trim()) return 'empty';
  const content = JSON.stringify([recipe, listing]).normalize('NFKC');
  if (
    /\b(?:sk-[a-zA-Z0-9_-]{12,}|gh[pousr]_[a-zA-Z0-9]{12,}|github_pat_|AKIA[A-Z\d]{16}|Bearer\s+\S+)|-----BEGIN [A-Z ]*PRIVATE KEY-----|[\w.%+-]+@[\w.-]+\.[a-z]{2,}|(?:api[_ -]?key|password|contraseña|access[_ -]?token)\s*[:=]|(?:localhost|127\.0\.0\.1|file:\/\/)|https?:\/\/[^\s/]+@/iu.test(
      content,
    )
  )
    return 'sensitive';
  return null;
}
