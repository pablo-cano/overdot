'use client';

import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { z } from 'zod';
import { authClient } from '@/lib/auth-client';
import { Button } from './ui/button';
import { Input, Label } from './ui/fields';

const credentials = z.object({ email: z.email().max(254), password: z.string().min(12).max(128) });
const nameSchema = z.string().trim().min(1).max(80);
type AuthError = 'activationError' | 'mismatch' | 'invalidCredentials' | 'invalidDetails' | 'rateLimited' | 'unavailable';

export function AuthForm({ mode, invite, desktop = false, personal = false, canRemember = true }: { personal?: boolean; desktop?: boolean; canRemember?: boolean; invite?: boolean; mode: 'signIn' | 'signUp' }) {
  const t = useTranslations('Auth');
  const portal = useTranslations('Portal');
  const local = useTranslations('Desktop');
  const [code, setCode] = useState('');
  const router = useRouter();
  const requested = useSearchParams().get('listing');
  const listing = requested === 'store' || z.uuid().safeParse(requested).success ? requested : null;
  const signingUp = mode === 'signUp';
  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<AuthError>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const details = credentials.safeParse({
      email: String(form.get('email') ?? '').trim(),
      password: form.get('password'),
    });
    const name = nameSchema.safeParse(form.get('name'));
    if (!details.success || (signingUp && !name.success)) {
      setError(signingUp ? 'invalidDetails' : 'invalidCredentials');
      return;
    }
    if (desktop && signingUp && form.get('confirm') !== details.data.password) {
      setError('mismatch');
      return;
    }
    setError(undefined);
    setPending(true);
    try {
      if (desktop && signingUp) {
        const created = await fetch(personal ? '/api/personal/owner' : '/api/desktop/owner', {
          method: 'POST', headers: { 'Content-Type': 'application/json',
            ...(personal ? { 'x-overdot-activation': String(form.get('activation') ?? '').trim() } : {}) },
          body: JSON.stringify({ ...details.data, name: name.data }),
        });
        if (personal && created.status === 403) return setError('activationError');
        if (created.status === 403) return window.location.replace('/sign-in');
        if (!created.ok) return setError('unavailable');
        const result = await authClient.signIn.email({ ...details.data, rememberMe: form.has('remember') });
        if (result.error) return window.location.replace('/sign-in');
        const response = await fetch('/api/account/recovery', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: details.data.password }),
        });
        if (!response.ok) return window.location.replace('/workspace/settings#recovery');
        setCode(z.string().parse((await response.json()).code));
        return;
      }
      const result = signingUp
        ? await authClient.signUp.email(
            { ...details.data, name: name.data ?? '' },
            invite ? { headers: { 'x-overdot-invite': String(form.get('invite') ?? '').trim() } } : undefined,
          )
        : await authClient.signIn.email({ ...details.data, rememberMe: form.has('remember') });
      if (!result.error) {
        router.replace(
          listing === 'store'
            ? '/workspace/store'
            : listing
              ? '/workspace/store?listing=' + listing
              : '/workspace',
        );
        router.refresh();
        return;
      }
      if (result.error.status === 429) setError('rateLimited');
      else if (!signingUp && (result.error.status === 401 || result.error.status === 400))
        setError('invalidCredentials');
      else if (signingUp && result.error.status < 500) setError('invalidDetails');
      else setError('unavailable');
    } catch {
      setError('unavailable');
    } finally {
      setPending(false);
    }
  }

  if (code) return (
    <section className="mt-6 grid gap-4 rounded-2xl border bg-card p-5 text-sm" aria-live="polite">
      <h2 className="text-lg font-semibold">{portal('recovery')}</h2>
      <p>{portal('saveCode')} {local('validity')}</p>
      <output dir="ltr" className="select-all rounded-xl bg-sidebar p-4 font-mono break-all">{code}</output>
      <Button type="button" className="rounded-full" onClick={() => window.location.replace('/workspace')}>{local('continue')}</Button>
    </section>
  );
  return (
    <>
      <form noValidate onSubmit={submit} className="mt-7 grid gap-4">
        {personal && signingUp && (
          <div className="grid gap-2">
            <Label htmlFor="activation">{local('activation')}</Label>
            <Input id="activation" name="activation" type="password" autoComplete="off" maxLength={128} required />
          </div>
        )}
        {invite && (
          <div className="grid gap-2">
            <Label htmlFor="invite">{t('inviteCode')}</Label>
            <Input id="invite" name="invite" type="password" autoComplete="off" maxLength={64} required />
          </div>
        )}
        {signingUp && (
          <div className="grid gap-2">
            <Label htmlFor="name">{t('name')}</Label>
            <Input id="name" name="name" autoComplete="name" maxLength={80} required />
          </div>
        )}
        <div className="grid gap-2">
          <Label htmlFor="email">{t('email')}</Label>
          <Input id="email" name="email" type="email" autoComplete="username" maxLength={254} required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="password">{t('password')}</Label>
          <div className="relative">
            <Input
              id="password"
              name="password"
              className="pe-12"
              type={visible ? 'text' : 'password'}
              autoComplete={signingUp ? 'new-password' : 'current-password'}
              maxLength={128}
              required
              aria-describedby={signingUp ? 'password-hint' : undefined}
            />
            <Button
              type="button"
              className="absolute end-1 top-1/2 -translate-y-1/2 rounded-full text-muted-foreground"
              size="icon"
              variant="ghost"
              aria-controls="password"
              aria-label={t(visible ? 'hidePassword' : 'showPassword')}
              onClick={() => setVisible(!visible)}
            >
              {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
            </Button>
          </div>
          {signingUp && (
            <p id="password-hint" className="text-xs text-muted-foreground">
              {t('passwordHint', { length: 12 })}
            </p>
          )}
        </div>
        {desktop && signingUp && (
          <div className="grid gap-2">
            <Label htmlFor="confirm">{portal('confirm')}</Label>
            <Input id="confirm" name="confirm" type="password" autoComplete="new-password" maxLength={128} required />
          </div>
        )}
        {(!signingUp || desktop) && <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          {canRemember ? <label className="flex cursor-pointer items-center gap-2">
            <input type="checkbox" name="remember" className="size-4 accent-primary" />{portal('remember')}
          </label> : <span className="text-xs text-muted-foreground">{local('temporary')}</span>}
          {!signingUp && <Link className="font-semibold underline underline-offset-4" href="/forgot-password">{portal('forgot')}</Link>}
        </div>}
        {error && (
          <p role="alert" className="text-sm font-medium text-danger">
            {error === 'activationError' ? local(error) : error === 'mismatch' ? portal(error) : t(error)}
          </p>
        )}
        <Button type="submit" size="lg" disabled={pending} className="mt-2 rounded-full">
          {pending ? t('working') : desktop && signingUp ? local('create') : t(mode)} <ArrowRight aria-hidden="true" />
        </Button>
      </form>
      {!desktop && <p className="mt-5 text-sm text-muted-foreground">
        {t(signingUp ? 'existingAccount' : 'newAccount')}{' '}
        <Link
          href={(signingUp ? '/sign-in' : '/sign-up') + (listing ? '?listing=' + listing : '')}
          className="font-semibold text-brand-accent underline underline-offset-3"
        >
          {t(signingUp ? 'signIn' : 'signUp')}
        </Link>
      </p>}
    </>
  );
}
