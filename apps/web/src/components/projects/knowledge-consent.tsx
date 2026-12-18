'use client';

import { useId } from 'react';
import { useTranslations } from 'next-intl';
import { Checkbox } from '@/components/ui/checkbox';

export function KnowledgeConsent({ lifetime }: { lifetime: 'conversation' | 'task' }) {
  const t = useTranslations('Knowledge');
  const hint = useId();
  const github = useTranslations('GitAccess');
  return (
    <div className="grid gap-1 rounded-xl bg-accent/40 px-3 py-2.5 text-sm">
      <label className="flex items-start gap-2 font-medium">
        <Checkbox name="includeKnowledge" aria-describedby={hint} className="mt-0.5" />
        {t('include')}
      </label>
      <p id={hint} className="pl-6 text-xs leading-5 text-muted-foreground">
        {t(lifetime === 'conversation' ? 'conversationConsent' : 'taskConsent')} {github('extra')}
      </p>
    </div>
  );
}
