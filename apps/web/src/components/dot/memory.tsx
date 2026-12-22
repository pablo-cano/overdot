'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';

export function MemoryChoice({
  withoutMemory,
  changeMemory,
  disabled,
  children,
}: {
  withoutMemory?: boolean;
  changeMemory: (skip: boolean) => void;
  disabled: boolean;
  children?: ReactNode;
}) {
  const t = useTranslations('Dot');
  return (
    <details className="min-w-0 px-1 text-sm [overflow-wrap:anywhere]">
      <summary className="cursor-pointer py-3">{t(withoutMemory ? 'withoutMemory' : 'memory')}</summary>
      <label className="flex items-center gap-2 min-h-11">
        <input
          type="checkbox"
          checked={!!withoutMemory}
          disabled={disabled}
          onChange={(e) => changeMemory(e.target.checked)}
        />
        {t('withoutMemory')}
      </label>
      <p className="text-muted-foreground">{t('memoryScope')}</p>
      {children}
    </details>
  );
}
