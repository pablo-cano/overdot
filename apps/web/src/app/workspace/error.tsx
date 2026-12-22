'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { useDotView } from '@/components/dot/view';

export default function WorkspaceError({ reset }: { reset: () => void }) {
  const t = useTranslations();
  const { simple, change } = useDotView();
  return (
    <section className="mx-auto grid max-w-md gap-4 px-5 py-20">
      <p role="alert">{t('Errors.unexpected')}</p>
      <Button onClick={reset}>{t('Common.retry')}</Button>
      <Button asChild variant="outline">
        <a
          href="/workspace?view=advanced"
          onClick={() => {
            if (simple) change();
          }}
        >
          {t('Dot.advanced')}
        </a>
      </Button>
    </section>
  );
}
