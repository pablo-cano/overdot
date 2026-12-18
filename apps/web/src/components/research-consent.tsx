'use client';

import { useId } from 'react';
import { useTranslations } from 'next-intl';
import { Checkbox } from './ui/checkbox';
import { Label } from './ui/fields';

export function ResearchConsent({ checked, onChange, disabled }: { checked: boolean; onChange: (enabled: boolean) => void; disabled?: boolean }) {
  const t = useTranslations('Research');
  const id = useId();
  return <div className="grid gap-1">
    <Label htmlFor={id} className="flex items-center gap-2"><Checkbox id={id} checked={checked} onCheckedChange={(value) => onChange(value === true)} disabled={disabled} aria-describedby={`${id}-hint`} />{t('discover')}</Label>
    {checked && <p id={`${id}-hint`} className="text-xs leading-5 text-muted-foreground">{t('discoverHint')}</p>}
  </div>;
}
