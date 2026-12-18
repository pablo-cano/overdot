'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';

export default function AppError({ reset }: { reset: () => void }) {
  const t = useTranslations();
  return (
    <main id="main" tabIndex={-1} className="mx-auto grid max-w-lg gap-4 p-8">
      <h1 className="text-xl font-semibold">{t('Errors.unexpected')}</h1>
      <Button type="button" onClick={reset} className="w-fit">{t('Common.retry')}</Button>
    </main>
  );
}
