'use client';
import { Choice } from './ui/choice';
import { useState } from 'react';
import { z } from 'zod';
import { useTranslations } from 'next-intl';
import {
  apiDefinition,
  apiRead,
  compileApi,
  materialize,
  type ApiDefinition,
  type ConnectorAction,
  type ApiError,
} from '@overdot/core';
import { post } from '@/lib/http-client';
import { Button } from './ui/button';
import { Input, Textarea } from './ui/fields';

const result = z.object({
  saved: z.array(z.object({ id: z.string(), name: z.string(), definition: apiDefinition })).optional(),
  approval: z.string().optional(),
  method: z.string().optional(),
  target: z.string().optional(),
  body: z.string().optional(),
  uncertain: z.boolean().optional(),
  status: z.number().optional(),
  reading: z.string().optional(),
});
export function ApiBundles({
  send,
  credentials,
}: {
  send: (a: ConnectorAction) => Promise<void>;
  credentials: boolean;
}) {
  const t = useTranslations();
  const [omitted, report] = useState<string[]>([]);
  const [draft, setDraft] = useState<ApiDefinition>([]),
    [saved, setSaved] = useState<NonNullable<z.infer<typeof result>['saved']>>([]),
    [error, fail] = useState<ApiError>(),
    [busy, wait] = useState(false),
    [reply, show] = useState<z.infer<typeof result>>(),
    [index, pick] = useState(0),
    [selected, select] = useState('');
  const item = saved.find((x) => x.id === selected) ?? saved[0],
    op = item?.definition[index];
  async function call(input: unknown) {
    wait(true);
    fail(undefined);
    show(undefined);
    const res = await post('/api/operations', input, result);
    wait(false);
    if ('error' in res) {
      fail(res.error);
      return;
    }
    if (res.data.saved) {
      setSaved(res.data.saved);
      pick(0);
    } else show(res.data);
  }
  return (
    <details
      onToggle={(e) => {
        if (e.target === e.currentTarget && e.currentTarget.open) void call({ action: 'list' });
      }}
      className="rounded-xl border p-3 text-sm"
    >
      <summary className="cursor-pointer font-semibold">{t('Workflows.bundle')}</summary>
      <p className="my-2">{t('Workflows.bundleHelp')}</p>
      <form
        className="grid gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void call({ action: 'save', name: new FormData(e.currentTarget).get('name'), definition: draft });
        }}
      >
        <label>
          {t('Hub.name')}
          <Input name="name" required maxLength={64} />
        </label>
        <label>
          {t('Advance.schema')}
          <Textarea
            required
            maxLength={500000}
            rows={3}
            onChange={(e) => {
              const skipped: string[] = [];
              const data = compileApi(e.target.value, skipped);
              report(skipped);
              setDraft(data);
              fail(!data.length && e.target.value ? 'invalid' : undefined);
            }}
          />
        </label>
        {omitted.length > 0 && (
          <details>
            <summary>
              {t('Flow.omitted')} ({omitted.length})
            </summary>
            <pre className="whitespace-pre-wrap break-all">{omitted.join('\n')}</pre>
          </details>
        )}
        {draft.map((o) => (
          <code className="break-all" key={o.tool}>
            {o.tool} · {o.method} {o.url}
          </code>
        ))}
        <Button disabled={busy || !draft.length}>
          {t('Common.save')} ({draft.length})
        </Button>
      </form>
      {item && op && (
        <form
          key={item.id + index}
          className="mt-4 grid gap-2"
          onChange={() => show(undefined)}
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget),
              credential = String(data.get('credential') || '') || undefined;
            const values = Object.fromEntries(
              op.fields.map((f) => [f.name, String(data.get('field.' + f.name) || '')]),
            );
            try {
              const { url, query } = materialize(op, values);
              if ((e.nativeEvent as SubmitEvent).submitter?.getAttribute('name') === 'pin') {
                const operation = apiRead.parse({ url, query, tool: op.tool });
                void send({ action: 'api', name: op.tool.slice(0, 60), operation, credential });
                return;
              }
              void call({ action: 'run', id: item.id, index, values, credential, approval: reply?.approval });
            } catch {
              fail('invalid');
            }
          }}
        >
          <fieldset disabled={busy} className="grid min-w-0 gap-2">
            <label>
              {t('Hub.name')}
              <Choice
                id="bundle"
                value={item.id}
                onChange={(v) => {
                  select(v);
                  pick(0);
                  show(undefined);
                }}
                items={saved.map((s) => ({ value: s.id, label: s.name }))}
              />
            </label>
            <label>
              {t('Advance.api')}
              <Choice
                id="bundle-method"
                value={String(index)}
                onChange={(v) => {
                  pick(Number(v));
                  show(undefined);
                }}
                items={item.definition.map((o, i) => ({ value: String(i), label: o.method + ' · ' + o.tool }))}
              />
            </label>
            <code className="break-all">{op.url}</code>
            {op.fields.map((f) => (
              <label key={f.name}>
                {f.location} · {f.name} ({f.type}
                {f.repeated ? '[]' : ''}){f.required ? ' *' : ''}
                <Input
                  required={f.required}
                  name={'field.' + f.name}
                  placeholder={f.repeated ? '[ … ]' : f.choices.join(' / ')}
                  maxLength={360}
                />
              </label>
            ))}
            {credentials && (
              <label>
                {t('Advance.bearer')}
                <Input autoComplete="new-password" name="credential" type="password" />
              </label>
            )}
            {reply?.approval && (
              <pre className="whitespace-pre-wrap break-all">
                {reply.method} {reply.target}
                {'\n'}
                {reply.body}
              </pre>
            )}
            <Button>{t(reply?.approval ? 'Workflows.approve' : 'Workflows.preview')}</Button>
            {op.method === 'GET' && reply?.status && !reply.uncertain && (
              <Button variant="outline" name="pin" type="submit">
                {t('Workflows.pin')}
              </Button>
            )}
            {reply?.uncertain && <p role="status">{t('Workflows.uncertain')}</p>}
            {reply?.status && (
              <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all">
                HTTP {reply.status}
                {'\n'}
                {reply.reading}
              </pre>
            )}
            <details>
              <summary>{t('Workflows.delete')}</summary>
              <Button
                type="button"
                variant="outline"
                onClick={() => void call({ action: 'remove', id: item.id })}
              >
                {t('Workflows.delete')} · {item.name}
              </Button>
            </details>
          </fieldset>
        </form>
      )}
      {error && <p role="alert">{t(`Errors.${error}`)}</p>}
    </details>
  );
}
