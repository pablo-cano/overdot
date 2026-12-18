import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Button } from '@/components/ui/button';

export default async function NotFoundPage() {
  const t = await getTranslations();
  return (
    <main id="main" tabIndex={-1} className="mx-auto grid min-h-80 max-w-lg content-center gap-4 p-6">
      <h1 className="text-3xl font-semibold">{t('Errors.notFoundTitle')}</h1>
      <p className="text-muted-foreground">{t('Errors.notFound')}</p>
      <Button asChild className="w-fit"><Link href="/">{t('Common.backHome')}</Link></Button>
    </main>
  );
}
