'use client';
import { ApiBundles } from './api-bundles';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { apiOperations, apiRead, type ConnectorAction } from '@overdot/core';
import { Button } from './ui/button';
import { Input, Textarea } from './ui/fields';
import { Choice } from './ui/choice';

export function ApiForm({
  send,
  busy,
  credentials,
}: {
  send: (a: ConnectorAction) => Promise<void>;
  busy: boolean;
  credentials: boolean;
}) {
  const t = useTranslations();
  const [operations, list] = useState<ReturnType<typeof apiOperations>>([]),
    [endpoint, url] = useState(''),
    [name, change] = useState(''),
    [error, invalid] = useState(false);
  const choose = (op: (typeof operations)[number]) => {
    if (op) {
      url(op.url);
      change(op.tool);
    }
  };
  return (
    <>
      <ApiBundles send={send} credentials={credentials} />
      <form
        className="grid gap-3 text-sm"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          try {
            const query = JSON.parse(String(form.get('query') || '{}'));
            const operation = apiRead.parse({ url: endpoint, tool: name, query });
            if (/[{}]/u.test(endpoint)) throw Error();
            invalid(false);
            void send({
              action: 'api',
              name: name.slice(0, 60),
              operation,
              credential: String(form.get('key') || '') || undefined,
            });
          } catch {
            invalid(true);
          }
        }}
      >
        <p>{t('Advance.apiHint')}</p>
        <label>
          {t('Advance.schema')}
          <Textarea
            maxLength={500000}
            rows={3}
            onChange={(e) => {
              const ops = apiOperations(e.target.value);
              list(ops);
              invalid(!!e.target.value && !ops.length);
              if (ops[0]) choose(ops[0]);
            }}
          />
        </label>
        {operations.length > 0 && (
          <Choice
            id="api-operation"
            key={operations[0]?.url}
            items={operations.map((op, i) => ({ value: String(i), label: op.tool }))}
            defaultValue="0"
            onChange={(v) => choose(operations[Number(v)]!)}
          />
        )}
        <label>
          {t('Hub.name')}
          <Input required maxLength={80} value={name} onChange={(e) => change(e.target.value)} />
        </label>
        <label>
          {t('Focus.address')}
          <Input required type="url" maxLength={1024} value={endpoint} onChange={(e) => url(e.target.value)} />
        </label>
        <label>
          {t('Advance.query')}
          <Input name="query" defaultValue="{}" maxLength={1300} />
        </label>
        {credentials && (
          <label>
            {t('Advance.bearer')}
            <Input name="key" type="password" autoComplete="new-password" />
          </label>
        )}
        {error && <p role="alert">{t('Errors.invalid')}</p>}
        <Button disabled={busy}>{t('Advance.testApi')}</Button>
      </form>
    </>
  );
}
