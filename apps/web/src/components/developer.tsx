'use client';
import { grants, type KeyChange } from '@overdot/core';
import type { apps } from '@overdot/db/workspace';
import { z } from 'zod';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { post } from '@/lib/http-client';
import { Input } from './ui/fields';
import { Button } from './ui/button';
type Data = Awaited<ReturnType<typeof apps>>;
export function Developer({ initial }: { initial: Data }) {
  const t = useTranslations('Developer'),
    all = useTranslations();
  const [data, set] = useState(initial),
    [error, show] = useState(''),
    [pending, start] = useTransition();
  const send = (change: KeyChange) =>
    start(async () => {
      show('');
      const res = await post('/api/developer', change, z.custom<NonNullable<Data>>());
      if ('error' in res) return show(all(`Errors.${res.error}`));
      set(res.data);
    });
  if (!data) return null;
  return (
    <details id="developer" className="min-w-0 rounded-xl border p-4 text-sm [overflow-wrap:anywhere]">
      <summary className="cursor-pointer font-semibold">{t('title')} · API v1</summary>
      <p className="my-3">
        {t('help')}{' '}
        <a className="underline" href="/api/v1/openapi.json">
          OpenAPI
        </a>
      </p>
      <code className="block overflow-auto rounded-lg bg-sidebar p-3">
        curl -H "Authorization: Bearer $OVERDOT_API_KEY" "$OVERDOT_URL/api/v1/capabilities"
      </code>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          send({
            action: 'issue',
            label: String(f.get('label')),
            days: Number(f.get('days')),
            grants: grants.filter((g) => f.has(g)),
          });
        }}
        className="my-4 grid gap-3"
      >
        <label>
          {t('app')}
          <Input name="label" required maxLength={64} />
        </label>
        <label>
          {t('days')}
          <Input name="days" type="number" defaultValue={7} min={1} max={90} required />
        </label>
        <div className="grid gap-2 sm:grid-cols-2">
          {grants.map((g) => (
            <label key={g}>
              <input type="checkbox" name={g} /> <code>{g}</code>
            </label>
          ))}
        </div>
        <Button disabled={pending}>{t('issue')}</Button>
      </form>
      {error && <p role="alert">{error}</p>}
      {data.token && (
        <div className="grid gap-2 rounded-lg bg-sidebar p-3">
          <code className="break-all select-all">{data.token}</code>
          <Button onClick={() => set({ ...data, token: undefined })}>{t('hide')}</Button>
        </div>
      )}
      {data.keys.map((k) => (
        <div key={k.id} className="grid gap-2 border-b py-3">
          <strong>
            {k.label} · {k.expires.slice(0, 16)}
          </strong>
          <code className="break-words">{k.grants.join(', ')}</code>
          <div className="flex flex-wrap gap-2">
            {(['rotate', 'revoke'] as const).map((action) => (
              <Button
                variant="outline"
                key={action}
                disabled={pending || (!k.active && action === 'rotate')}
                onClick={() => {
                  if (confirm(t(action) + ' · ' + k.label + '?')) send({ action, id: k.id });
                }}
              >
                {t(action)}
              </Button>
            ))}
          </div>
        </div>
      ))}
      <details className="mt-4">
        <summary>{t('log')}</summary>
        {data.log.map((l) => (
          <p key={l.id}>
            {l.at.slice(0, 19)} · {l.label} · {l.operation} · {l.status}
          </p>
        ))}
      </details>
    </details>
  );
}
