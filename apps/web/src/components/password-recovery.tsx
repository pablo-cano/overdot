'use client';

import { KeyRound } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { z } from 'zod';
import { passwordSchema, recoverySchema } from '@overdot/core';
import { authClient } from '@/lib/auth-client';
import { post } from '@/lib/http-client';
import { Button } from './ui/button';
import { Input, Label } from './ui/fields';

export function RecoveryKit() {
  const t = useTranslations('Portal');
  const [code, setCode] = useState('');
  const [state, setState] = useState<'pending' | 'wrongPassword' | 'limited' | 'failed'>();

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const password = new FormData(form).get('current');
    setState('pending');
    try {
      const result = await fetch('/api/account/recovery', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }),
      });
      if (!result.ok) {
        setState(result.status === 429 ? 'limited' : result.status === 400 ? 'wrongPassword' : 'failed');
        return;
      }
      const issued = z.object({ code: recoverySchema.shape.code }).parse(await result.json());
      form.reset();
      setCode(issued.code);
      setState(undefined);
    } catch {
      setState('failed');
    }
  }

  return (
    <section id="recovery" aria-labelledby="recovery-title" className="grid min-w-0 gap-3 border-t pt-5 text-sm">
      <h3 id="recovery-title" className="flex items-center gap-2 text-base font-semibold"><KeyRound className="size-4" />{t('recovery')}</h3>
      <p className="max-w-2xl leading-6 text-muted-foreground">{t('kitGuide')}</p>
      {code ? <div className="grid min-w-0 justify-items-start gap-3 rounded-xl bg-sidebar p-4">
        <p role="status">{t('saveCode')}</p>
        <output dir="ltr" className="max-w-full font-mono break-all select-all">{code}</output>
        <Button type="button" onClick={() => setCode('')}>{t('stored')}</Button>
      </div> : <form onSubmit={generate} className="flex flex-wrap items-end gap-3">
        <div className="grid w-full max-w-xs gap-1.5">
          <Label htmlFor="current">{t('current')}</Label>
          <Input id="current" type="password" autoComplete="current-password" name="current" required maxLength={128} />
        </div>
        <Button disabled={state === 'pending'} type="submit" variant="outline">{t('generate')}</Button>
        {state && state !== 'pending' && <p role="alert" className="w-full text-danger">{t(state)}</p>}
      </form>}
      <ChangePassword onChange={() => setCode('')} />
    </section>
  );
}

export function ResetPassword({ help, desktop = false, personal = false }: { personal?: boolean; help?: string; desktop?: boolean }) {
  const local = useTranslations('Desktop');
  const t = useTranslations('Portal');
  const auth = useTranslations('Auth');
  const [state, setState] = useState<'pending' | 'mismatch' | 'invalidCode' | 'failed' | 'done' | 'length'>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = form.get('password');
    if (!passwordSchema.safeParse(password).success) return setState('length');
    if (password !== form.get('confirm')) return setState('mismatch');
    const data = recoverySchema.safeParse({ email: String(form.get('email')).trim(), code: form.get('code'), password });
    if (!data.success) return setState('invalidCode');
    setState('pending');
    const result = await post('/api/recovery', data.data, z.object({ saved: z.literal(true) }));
    setState('data' in result ? 'done' : result.error === 'invalid' ? 'invalidCode' : 'failed');
  }

  if (state === 'done') return <div className="grid gap-4 py-6">
    <p role="status">{t('done')}</p>
    <Button asChild className="rounded-full"><Link href="/sign-in">{auth('signIn')}</Link></Button>
  </div>;

  return (
    <>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">{personal ? local('personalRecover') : desktop ? local('recover') : t('how')}</p>
      <form className="mt-5 grid gap-3" noValidate onSubmit={submit}>
        {(['email', 'code', 'password', 'confirm'] as const).map((field) => (
          <div className="grid gap-1.5" key={field}>
            <Label htmlFor={field}>{field === 'email' ? auth('email') : t(field)}</Label>
            <Input required type={field === 'email' ? 'email' : 'password'} id={field} name={field}
              autoComplete={field === 'email' ? 'username' : field === 'code' ? 'off' : 'new-password'}
              maxLength={field === 'email' ? 254 : 128} />
          </div>
        ))}
        <p className="text-xs text-muted-foreground">{auth('passwordHint', { length: 12 })}</p>
        {state && state !== 'pending' && <p role="alert" className="text-sm text-danger">
          {state === 'length' ? auth('passwordHint', { length: 12 }) : t(state)}
        </p>}
        <Button type="submit" disabled={state === 'pending'} size="lg" className="rounded-full">{t('reset')}</Button>
      </form>
      <details className="my-4 text-sm leading-6">
        <summary className="cursor-pointer font-semibold">{t('lost')}</summary>
        <p className="my-2">{desktop ? local('lost') : t('noCode')}</p>
        {help && <a data-support className="me-4 underline" href={help} rel="noreferrer">{t('support')}</a>}
        {!desktop && <Link className="underline" href="/docs/installation">{t('operatorHelp')}</Link>}
      </details>
      <Link className="text-sm font-semibold underline underline-offset-4" href="/sign-in">{auth('signIn')}</Link>
    </>
  );
}

function ChangePassword({ onChange }: { onChange: () => void }) {
  const t = useTranslations('Portal');
  const auth = useTranslations('Auth');
  const [state, setState] = useState<'pending' | 'mismatch' | 'wrongPassword' | 'changed' | 'length' | 'failed'>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const newPassword = String(data.get('password'));
    if (!passwordSchema.safeParse(newPassword).success) return setState('length');
    if (newPassword !== data.get('confirm')) return setState('mismatch');
    setState('pending');
    try {
      const result = await authClient.changePassword({
        currentPassword: String(data.get('current')), newPassword, revokeOtherSessions: true,
      });
      if (result.error) return setState(result.error.status === 400 ? 'wrongPassword' : 'failed');
      form.reset();
      onChange();
      setState('changed');
    } catch {
      setState('failed');
    }
  }

  return <details>
    <summary className="w-fit cursor-pointer py-2 font-semibold">{t('change')}</summary>
    <form className="grid max-w-md gap-3 py-2" onSubmit={submit}>
      <p className="leading-6 text-muted-foreground">{t('changeGuide')}</p>
      {(['current', 'password', 'confirm'] as const).map((field) => (
        <div className="grid gap-1.5" key={field}>
          <Label htmlFor={'change-' + field}>{t(field)}</Label>
          <Input required type="password" id={'change-' + field} name={field}
            autoComplete={field === 'current' ? 'current-password' : 'new-password'} maxLength={128} />
        </div>
      ))}
      <p className="text-xs text-muted-foreground">{auth('passwordHint', { length: 12 })}</p>
      {state && state !== 'pending' && <p role={state === 'changed' ? 'status' : 'alert'}>
        {state === 'length' ? auth('passwordHint', { length: 12 }) : t(state)}
      </p>}
      <Button type="submit" className="w-fit" disabled={state === 'pending'}>{t('change')}</Button>
    </form>
  </details>;
}
