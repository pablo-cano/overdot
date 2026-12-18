import Link from 'next/link';
import { isPublicSite } from '@/server/site';
import { getTranslations } from 'next-intl/server';
import { BrandMark } from './brand-mark';
export { BrandMark };

export async function Brand({ href = '/' }: { href?: string }) {
  const t = await getTranslations('Common');
  return (
    <Link href={href} aria-label={t('home')} className="inline-flex w-fit items-center gap-2 text-[1.35rem] leading-none font-bold tracking-[-0.06em]">
      <BrandMark className="size-8" />
      <span>overdot{isPublicSite() && <span className="text-muted-foreground max-[370px]:hidden">.dev</span>}</span>
    </Link>
  );
}
