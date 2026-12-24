'use client';
import {McpCard} from './mcp-card';
import { effectSnapshot, mcpParameters, type EffectAction, type Connector } from '@overdot/core';
import { useTranslations } from 'next-intl';
import { useState, useEffect, useId } from 'react';
import { post } from '@/lib/http-client';
import { Button } from './ui/button';
import { Choice } from './ui/choice';
import { Label, Textarea } from './ui/fields';

const route = '/api/connectors/effects';
export function McpEffect({ connection }: { connection: Connector }) {
  const options = connection.discovered.filter((d) => d.writable);
  const id = useId();
  const t = useTranslations('Learn');
  const [tool, pick] = useState(options[0]?.name);
  const [parameters, edit] = useState('{}');
  const [item, set] = useState<ReturnType<typeof effectSnapshot.parse>>(null);
  const [failed, fail] = useState(false);
  const [pending, wait] = useState(false);
  const open = item?.state === 'approved' || item?.state === 'running';
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      const result = await post(route, { action: 'latest', connector: connection.id }, effectSnapshot);
      if (active && 'data' in result) set(result.data);
    };
    const clock = setInterval(() => void refresh(), 2200);
    void refresh();
    return () => {
      active = false;
      clearInterval(clock);
    };
  }, [connection.id]);
  async function act(form: EffectAction) {
    wait(true);
    fail(false);
    const r = await post(route, form, effectSnapshot);
    if ('error' in r) fail(true);
    else set(r.data);
    wait(false);
  }
  return (
    <div className="grid gap-3 text-sm">
      <strong>{connection.name}</strong>
      <code className="break-all">{connection.manual?.url}</code>
      {item && (
        <div className="rounded-xl border p-3">
          <strong>{t(item.reconciled ? 'reconciled' : item.state)}</strong>
          {item.state === 'uncertain' && !item.reconciled &&
            <Button className="h-auto min-h-10 max-w-full py-2 whitespace-normal" variant="outline" disabled={pending} onClick={() => {
              if (window.confirm(t('reconcile'))) void act({ action: 'reconcile', id: item.id });
            }}>{t('reconcile')}</Button>}
          <pre className="my-2 whitespace-pre-wrap [overflow-wrap:anywhere]" dir="ltr">
            {item.tool + '\n' + item.parameters}
          </pre>
          {item.reading && (
            <p className="break-all" dir="auto">
              {item.reading}
            </p>
          )}
          {item.state === 'review' && item.revision === connection.revision && (
            <div className="flex flex-wrap gap-2">
              <Button disabled={pending} onClick={() => void act({ action: 'approve', id: item.id })}>
                {t('execute')}
              </Button>
              <Button variant="outline" disabled={pending} onClick={() => void act({ action: 'dismiss', id: item.id })}>
                {t('dismiss')}
              </Button>
            </div>
          )}
        </div>
      )}
      {!open && (item?.state !== 'uncertain' || item.reconciled) && (item?.state !== 'review' || item.revision !== connection.revision) && (
        <>
          <Label htmlFor={id}>{t('write')}</Label>
          <Choice
            id={id}
            value={tool}
            onChange={(v) => {
              pick(v);
              edit('{}');
            }}
            items={options.map((d) => ({ label: d.name, value: d.name }))}
          />
          <pre className="max-h-40 overflow-auto whitespace-pre-wrap">
            {options.find((d) => d.name === tool)?.inputs}
          </pre>
          <McpCard inputs={options.find(d=>d.name===tool)?.inputs} value={parameters} edit={edit}/>
          <Label>
            {t('parameters')}
            <Textarea dir="ltr" maxLength={2048} value={parameters} onChange={(e) => edit(e.target.value)} />
          </Label>
          <Button
            disabled={pending || !tool || !mcpParameters.safeParse(parameters).success}
            onClick={() =>
              tool &&
              void act({
                action: 'stage',
                id: crypto.randomUUID(),
                connector: connection.id,
                revision: connection.revision,
                tool,
                parameters,
              })
            }
          >
            {t('stage')}
          </Button>
        </>
      )}
      {failed && (
        <p role="alert" className="text-danger">
          {t('effectFail')}
        </p>
      )}
    </div>
  );
}
