'use client';
import { useRouter } from 'next/navigation';
import { useState, useEffect, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { z } from 'zod';
import type { connectView } from '@overdot/db/workspace';
import type { DeviceControl } from '@overdot/core';
import { post } from '@/lib/http-client';
import { Input } from './ui/fields';
import { Button } from './ui/button';
type Data = Awaited<ReturnType<typeof connectView>>;
export function Devices({ initial }: { initial: Data }) {
  const t = useTranslations();
  const [code, set] = useState<string>(),
    [error, show] = useState(''),
    [active, toggle] = useState(false),
    [pending, start] = useTransition();
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => router.refresh(), 10000);
    return () => clearInterval(id);
  }, [active, router]);
  if (!initial) return null;
  const send = (form: DeviceControl) =>
    start(async () => {
      show('');
      const res = await post('/api/connect', form, z.object({ code: z.string().optional() }));
      if ('error' in res) return show(t(`Errors.${res.error}`));
      set(res.data.code);
      router.refresh();
    });
  return (
    <details
      className="min-w-0 rounded-xl border p-4 text-sm [overflow-wrap:anywhere]"
      id="connect"
      onToggle={(e) => {
        toggle(e.currentTarget.open);
        if (!e.currentTarget.open) set(undefined);
      }}
    >
      <summary className="cursor-pointer font-semibold">{t('Paired.title')}</summary>
      <p className="my-3">{t('Paired.help')}</p>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          send({ action: 'register', label: String(new FormData(e.currentTarget).get('device')) });
        }}
      >
        <label>
          {t('Paired.device')}
          <Input name="device" required maxLength={64} />
        </label>
        <Button disabled={pending}>{t('Paired.code')}</Button>
      </form>
      {code && <code className="my-3 block select-all break-all rounded-lg bg-sidebar p-3">{code}</code>}
      {error && <p role="alert">{error}</p>}
      {initial.devices.map((d) => (
        <div key={d.id} className="my-4 grid gap-2 border-t pt-3">
          <strong>
            {d.label} · {d.id.slice(0, 8)} · {t(d.online ? 'Paired.active' : 'Paired.idle')}
          </strong>
          <span>
            {d.seen?.slice(0, 19)} → {d.expires.slice(0, 19)} · text-count
          </span>
          {d.online &&
            initial.flows.map((f) => (
              <Button
                variant="outline"
                key={f.id}
                disabled={pending}
                onClick={() => send({ action: 'assign', device: d.id, flow: f.id, revision: f.revision })}
              >
                {t('Paired.send')} · {f.name.slice(0, 24)} · {f.id.slice(0, 8)}
              </Button>
            ))}
          <Button
            disabled={pending}
            variant="outline"
            className="justify-self-start"
            onClick={() => {
              if (confirm(t('Developer.revoke') + ' · ' + d.label + '?')) send({ action: 'revoke', device: d.id });
            }}
          >
            {t('Developer.revoke')}
          </Button>
        </div>
      ))}
      {initial.jobs.map((j) => (
        <div key={j.id} className="flex flex-wrap items-center gap-2 border-t py-2">
          <a className="underline" href={'/workspace/tasks?view=office#flow-' + j.flow}>
            {j.label} · {j.flow.slice(0, 8)} · {t(`Flow.${j.state}`)}
          </a>
          {j.result
            ? t('Paired.counts', j.result)
            : j.state !== 'stopped' && (
                <Button disabled={pending} variant="outline" onClick={() => send({ action: 'cancel', job: j.id })}>
                  {t('Paired.cancel')}
                </Button>
              )}
        </div>
      ))}
    </details>
  );
}
