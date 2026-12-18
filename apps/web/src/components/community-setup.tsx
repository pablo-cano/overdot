'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { z } from 'zod';
import { Button } from './ui/button';
import { Input, Label } from './ui/fields';
import { post } from '@/lib/http-client';

export function CommunitySetup() {
  const t = useTranslations('Setup');
  const router = useRouter();
  const [token, setToken] = useState('');
  const [pending, setPending] = useState(false);
  const [denied, setDenied] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!/^[a-f0-9]{64}$/u.test(token.trim()) || pending) { setDenied(true); return; }
    setPending(true); setDenied(false);
    const result = await post('/api/setup', { token: token.trim() }, z.object({ claimed: z.literal(true) }));
    setToken(''); setPending(false);
    if ('error' in result) setDenied(true);
    else router.refresh();
  }
  return <form onSubmit={submit} className="grid max-w-xl gap-3 rounded-xl border border-border bg-card p-5">
    <Label htmlFor="setup-token">{t('token')}</Label>
    <Input id="setup-token" type="password" autoComplete="off" value={token} onChange={(event) => setToken(event.currentTarget.value)} maxLength={70} required aria-describedby="setup-token-hint" />
    <p id="setup-token-hint" className="text-sm text-muted-foreground">{t('tokenHint')}</p>
    {denied && <p role="alert" className="text-sm text-danger">{t('denied')}</p>}
    <Button className="w-fit" disabled={pending || !token.trim()} type="submit">{t('claim')}</Button>
  </form>;
}
