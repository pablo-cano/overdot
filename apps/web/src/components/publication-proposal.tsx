'use client';

import { resourceIdSchema, type ApiError } from '@overdot/core';
import { proposalInput } from '@overdot/core/trust';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { post } from '@/lib/http-client';
import { Button } from './ui/button';
import { Input, Label, Textarea } from './ui/fields';

export function PublicationProposal({ taskId }: { taskId: string }) {
  const t = useTranslations();
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError>();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input = proposalInput.safeParse({ taskId, branch: form.get('branch'), title: form.get('title'), body: form.get('body') });
    if (!input.success) { setError('invalid'); return; }
    setBusy(true); setError(undefined);
    const response = await post('/api/approvals/publication', input.data, resourceIdSchema);
    setBusy(false);
    if ('error' in response) setError(response.error);
    else setSubmitted(true);
  }
  return <form onSubmit={submit} className="mt-5 grid min-w-0 gap-3 rounded-xl border border-border bg-card p-5">
    <h2 className="text-lg font-semibold">{t('Publication.proposal')}</h2>
    <p className="text-sm text-muted-foreground">{t('Publication.limit')}</p>
    <div className="grid gap-1.5"><Label htmlFor="proposal-branch">{t('Publication.proposedBranch')}</Label><Input id="proposal-branch" name="branch" required maxLength={100} defaultValue={`overdot/${taskId.slice(0, 12)}`} /></div>
    <div className="grid gap-1.5"><Label htmlFor="proposal-title">{t('Publication.title')}</Label><Input id="proposal-title" name="title" required maxLength={120} /></div>
    <div className="grid gap-1.5"><Label htmlFor="proposal-description">{t('Publication.description')}</Label><Textarea id="proposal-description" name="body" maxLength={2000} /></div>
    {error && <p role="alert" className="text-sm text-danger">{t(`Errors.${error}`)}</p>}
    {submitted && <p role="status" className="text-sm">{t('Publication.requested')} <Link className="underline" href="/workspace/approvals">{t('Approvals.headline')}</Link></p>}
    <Button className="w-fit" disabled={busy} type="submit">{t('Publication.request')}</Button>
  </form>;
}
