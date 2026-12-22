'use client';

import type { ApiError } from '@overdot/core';
import { automationSnapshotSchema, occurrenceSchema, type AutomationAction, type AutomationSnapshot } from '@overdot/core/automation';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { z } from 'zod';
import { mutate } from '@/lib/http-client';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from './ui/alert-dialog';
import { Button } from './ui/button';

const response = z.union([z.object({ automation: automationSnapshotSchema }), z.object({ occurrence: occurrenceSchema })]);

export function AutomationActions({ item, researchUnavailable, onChanged }: { onChanged?:()=>void; item: AutomationSnapshot; researchUnavailable: boolean }) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<ApiError>();
  const [outcome, setOutcome] = useState<z.infer<typeof occurrenceSchema>['outcome']>();
  const request = useRef<string>(null);

  async function submit(action: AutomationAction) {
    if (pending) return;
    setError(undefined);
    setOutcome(undefined);
    setPending(true);
    const result = await mutate('PATCH', `/api/automations/${item.id}`, action, response);
    setPending(false);
    if ('error' in result) setError(result.error);
    else {
      if ('occurrence' in result.data) { request.current = null; setOutcome(result.data.occurrence.outcome); }
      if (action.action === 'remove') setOpen(false);
      onChanged?.();
      router.refresh();
    }
  }
  if (item.cancelledAt) return null;
  const exhausted = item.emitted >= item.maxRuns;
  return (
    <div className="grid gap-2">
      <AlertDialog open={open} onOpenChange={setOpen}>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" disabled={pending || exhausted || researchUnavailable} onClick={() => { request.current ??= crypto.randomUUID(); void submit({ action: 'run', requestId: request.current }); }}>{t('Automations.run')}</Button>
          <Button type="button" size="sm" variant="outline" disabled={pending || exhausted || (!item.enabled && (researchUnavailable || (item.rule.kind === 'once' && !!item.emitted)))} onClick={() => submit({ action: 'toggle', enabled: !item.enabled, version: item.version })}>{t(item.enabled ? 'Automations.pause' : 'Automations.resume')}</Button>
          <AlertDialogTrigger asChild><Button type="button" size="sm" variant="outline" disabled={pending}>{t('Automations.remove')}</Button></AlertDialogTrigger>
        </div>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>{t('Automations.remove')}</AlertDialogTitle><AlertDialogDescription>{t('Automations.removeHint')}</AlertDialogDescription></AlertDialogHeader>
          {error && <p role="alert" className="text-sm text-danger">{t(`Errors.${error}`)}</p>}
          <AlertDialogFooter><AlertDialogCancel disabled={pending}>{t('Common.cancel')}</AlertDialogCancel><Button type="button" disabled={pending} onClick={() => submit({ action: 'remove', version: item.version })}>{t('Automations.confirmRemove')}</Button></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {error && !open && <p role="alert" className="text-sm text-danger">{t(`Errors.${error}`)}</p>}
      {outcome && <p role="status" className="text-sm text-muted-foreground">{t(`Automations.outcomes.${outcome}`)}</p>}
    </div>
  );
}
