'use client';

import { type ApiError } from '@overdot/core';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { z } from 'zod';
import { post } from '@/lib/http-client';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from './ui/alert-dialog';
import { Button } from './ui/button';

export function ApprovalControls({ taskId, fingerprint, code, publication = false }: { taskId: string; fingerprint: string; code: string; publication?: boolean }) {
  const t = useTranslations();
  const router = useRouter();
  const [decision, setDecision] = useState<'approve' | 'reject'>('approve');
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError>();

  async function submit() {
    setPending(true); setError(undefined);
    const response = await post(`/api/approvals/${publication ? 'publication/' : ''}${taskId}`, publication ? { approve: decision === 'approve', fingerprint } : { decision, fingerprint }, z.object({ saved: z.literal(true) }));
    setPending(false);
    if ('error' in response) setError(response.error);
    else { setOpen(false); router.refresh(); }
  }

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <div className="flex flex-wrap gap-2">
        <AlertDialogTrigger asChild><Button type="button" size="sm" onClick={() => { setDecision('approve'); setError(undefined); }}>{t('Approvals.approve')}</Button></AlertDialogTrigger>
        <Button type="button" size="sm" variant="outline" onClick={() => { setDecision('reject'); setError(undefined); setOpen(true); }}>{t('Approvals.reject')}</Button>
      </div>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>{t(`Approvals.${decision}`)} · {code}</AlertDialogTitle><AlertDialogDescription>{t(publication ? 'Publication.confirm' : decision === 'approve' ? 'Approvals.confirmAllow' : 'Approvals.confirmDeny')}</AlertDialogDescription></AlertDialogHeader>
        {error && <p role="alert" className="text-sm text-danger">{t(error === 'busy' ? 'Approvals.closed' : `Errors.${error}`)}</p>}
        <AlertDialogFooter><AlertDialogCancel disabled={pending}>{t('Common.cancel')}</AlertDialogCancel><Button type="button" disabled={pending} onClick={submit}>{t('Approvals.confirm')}</Button></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}