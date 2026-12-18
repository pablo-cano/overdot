'use client';

import { curatedModel, generationProviders, modelExternalId, type ApiError } from '@overdot/core';
import type { modelControl } from '@overdot/db/workspace';
import { Check, Minus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useId, useState, useTransition } from 'react';
import { z } from 'zod';
import { post } from '@/lib/http-client';
import { ActionDialog } from './ui/action-dialog';
import { Button } from './ui/button';
import { SearchChoice } from './ui/choice';
import { Label } from './ui/fields';

type Access = Awaited<ReturnType<ReturnType<typeof modelControl>['accountAccess']>>;

export function AccountAccess({
  accounts,
  grants,
  models,
  endpoint = '/api/admin/models',
}: Access & { endpoint?: string }) {
  const t = useTranslations();
  const router = useRouter();
  const [refreshing, refresh] = useTransition();
  const uid = useId();
  const [account, setAccount] = useState(accounts.length === 1 ? accounts[0]!.id : '');
  const [editing, setEditing] = useState('');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<ApiError | 'saved'>();
  const pending = refreshing || saving;
  const options = accounts.map(({ id, name }) => ({ value: id, label: `${name} · ${id.slice(-8)}` }));
  const person = options.find((option) => option.value === account);
  const granted = new Set(grants.filter((g) => g.accountId === account).map((g) => g.modelId));
  const groups = generationProviders
    .map((provider) => {
      const rows = models.filter(
        (entry) =>
          entry.provider === provider &&
          (granted.has(entry.id) || (entry.enabled && entry.discovered)) &&
          curatedModel(provider, modelExternalId(provider, entry.id)),
      );
      return { provider, rows };
    })
    .filter(({ rows }) => rows.length);
  return (
    <div className="grid min-w-0 gap-5">
      <div className="grid min-w-0 gap-2">
        <Label htmlFor={uid}>{t('Admin.account')}</Label>
        <SearchChoice
          id={uid}
          value={account}
          onChange={(v) => {
            setAccount(v);
            setStatus(undefined);
            setEditing('');
          }}
          items={options}
          disabled={pending}
        />
      </div>
      {!person ? (
        <p className="text-sm text-muted-foreground">{t('Hub.chooseAccount')}</p>
      ) : !groups.length ? (
        <p className="text-sm text-muted-foreground">{t('Admin.enableBeforeGrant')}</p>
      ) : (
        groups.map(({ provider, rows }) => (
          <section key={provider} className="grid min-w-0 gap-2">
            <h3 className="text-sm font-semibold">{t(`Agents.${provider}`)}</h3>
            <ul className="grid min-w-0 divide-y rounded-xl border px-3">
              {rows.map(({ id, enabled, discovered, providerEnabled }) => {
                const name = modelExternalId(provider, id);
                const allowed = granted.has(id);
                const paused = !providerEnabled || !enabled || !discovered;
                const Icon = allowed ? Check : Minus;
                const label = t(allowed ? 'Admin.revoke' : 'Admin.grant');
                async function submit() {
                  if (pending) return;
                  setSaving(true);
                  setStatus(undefined);
                  const result = await post(
                    endpoint,
                    { action: 'grant', accountId: account, id, allowed: !allowed, providerId: provider },
                    z.object({ saved: z.literal(true) }),
                  );
                  if ('error' in result) setStatus(result.error);
                  else {
                    setEditing('');
                    setStatus('saved');
                    refresh(() => router.refresh());
                  }
                  setSaving(false);
                }
                return (
                  <li key={id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-3">
                    <div className="grid min-w-0 gap-1">
                      <span className="text-sm font-medium [overflow-wrap:anywhere]">{name}</span>
                      <span className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Icon className="size-3.5" aria-hidden="true" />
                        {t(allowed ? 'Access.yes' : 'Access.no')}
                        {paused && <> · {t('Access.paused')}</>}
                      </span>
                    </div>
                    <ActionDialog
                      open={editing === id}
                      busy={pending}
                      onOpenChange={(v) => {
                        setEditing(v ? id : '');
                        setStatus(undefined);
                      }}
                      label={`${t(allowed ? 'Access.remove' : 'Access.add')} · ${name}`}
                      trigger={t(allowed ? 'Access.remove' : 'Access.add')}
                    >
                      <p className="text-sm leading-6 [overflow-wrap:anywhere]">
                        {t(allowed ? 'Access.revoke' : 'Access.grant', {
                          account: person.label,
                          model: name,
                          provider: t(`Agents.${provider}`),
                        })}
                      </p>
                      {paused && <p className="text-sm text-muted-foreground">{t('Access.paused')}</p>}
                      {status && status !== 'saved' && (
                        <p role="alert" className="text-sm text-danger">
                          {t(`Errors.${status}`)}
                        </p>
                      )}
                      <Button onClick={() => void submit()} disabled={pending}>
                        {label}
                      </Button>
                    </ActionDialog>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
      {status === 'saved' && (
        <p role="status" className="text-sm">
          {t('Admin.saved')}
        </p>
      )}
    </div>
  );
}
