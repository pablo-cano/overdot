'use client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, Copy } from 'lucide-react';
import { Button } from './ui/button';

export function InstallCommand({ command = 'node deployment/community/install.mjs install "$HOME/.overdot-community" overdot_local 3230' }: { command?: string }) {
  const t = useTranslations('Install');
  const [state, set] = useState<'manual' | 'copied' | 'copy'>('copy');
  return (
    <div className="my-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-background p-4">
      <code className="min-w-0 flex-1 basis-96 text-sm whitespace-pre-wrap [overflow-wrap:anywhere] select-all">{command}</code>
      <Button
        variant="outline"
        className="rounded-full"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(command);
            set('copied');
          } catch {
            set('manual');
          }
        }}
      >
        {state === 'copied' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        <span aria-live="polite">{t(state === 'manual' ? 'copy' : state)}</span>
      </Button>
      {state === 'manual' && <p role="status">{t('manual')}</p>}
    </div>
  );
}
