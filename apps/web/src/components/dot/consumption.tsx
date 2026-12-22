'use client';

import { useEffect, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { budgetRow, type BudgetRow, type TurnSnapshot } from '@overdot/core';
import { post } from '@/lib/http-client';
import { Button } from '../ui/button';
import { canPrice, estimateUSD, remaining, type Rates } from './cost';

function CurrentLimits({ agentId, projectId }: { agentId: string; projectId?: string }) {
  const t = useTranslations();
  const [rows, set] = useState<BudgetRow[] | null>();
  useEffect(() => {
    const controller = new AbortController();
    void post(
      '/api/budgets/status',
      { agentId, projectId },
      budgetRow.array(),
      false,
      controller.signal,
    ).then((result) => {
      if (!controller.signal.aborted) set('data' in result ? result.data : null);
    });
    return () => controller.abort();
  }, [agentId, projectId]);
  if (!rows) return <p role="status">{t(rows === null ? 'Errors.unexpected' : 'Dot.checkLimits')}</p>;
  const left = remaining(rows);
  return (
    <div role="status" className="space-y-1">
      <strong>{left === null ? t('Budgets.none') : t('Dot.remaining', { count: left })}</strong>
      {rows.map((row) => (
        <p key={row.scope}>
          {row.name ?? t('Agents.defaultName')} ·{' '}
          {row.limit === null ? t('Budgets.none') : t('Budgets.count', { used: row.used, total: row.limit })}
        </p>
      ))}
      <p className="text-muted-foreground">{t('Dot.limitScope')}</p>
    </div>
  );
}

export function ChatLimits({
  agentId,
  projectId,
  go,
}: {
  agentId: string;
  projectId?: string;
  go: (path: string) => void;
}) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  return (
    <details className="text-sm [overflow-wrap:anywhere]" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer py-3">{t('Budgets.title')}</summary>
      {open && <CurrentLimits key={agentId + (projectId ?? '')} agentId={agentId} projectId={projectId} />}
      <Button
        type="button"
        className="mt-2"
        variant="outline"
        onClick={() => go('/workspace/settings/consumption?agent=' + agentId)}
      >
        {t('Consumption.title')}
      </Button>
    </details>
  );
}

export function TurnCost({ turn }: { turn: TurnSnapshot }) {
  const t = useTranslations();
  const fmt = useFormatter();
  const [rates, set] = useState<Rates>({ input: '', output: '', cached: '' });
  const { usage, requestModel, modelRequests: count } = turn;
  if (!count || turn.voiceModel) return null;
  const amount = estimateUSD(usage, count, rates);
  function field(key: keyof Rates, label: string) {
    return (
      <label className="grid gap-1">
        {label}
        <input
          type="text"
          inputMode="decimal"
          maxLength={16}
          className="min-h-11 w-full min-w-0 rounded-lg border bg-background px-2"
          value={rates[key]}
          onChange={(event) => set({ ...rates, [key]: event.target.value })}
        />
      </label>
    );
  }
  return (
    <details className="mt-1 min-w-0 text-sm [overflow-wrap:anywhere]">
      <summary className="cursor-pointer py-3">{t('Dot.turnCost')}</summary>
      <p>
        {requestModel && requestModel + ' · '}
        {t('Collaboration.modelRequests', { count })}
      </p>
      {usage?.inputTokens != null && usage.outputTokens != null && (
        <p>{t('Collaboration.tokens', { input: usage.inputTokens, output: usage.outputTokens })}</p>
      )}
      {usage?.cachedInputTokens != null && <p>{t('Coding.cached', { tokens: usage.cachedInputTokens })}</p>}
      {requestModel && turn.state === 'completed' && !turn.stopped && canPrice(usage, count) ? (
        <fieldset className="grid min-w-0 gap-2 py-2">
          <legend>{t('Dot.rateScope')}</legend>
          {usage.cachedInputTokens === null && <p>{t('Dot.flatInput')}</p>}
          {field('input', t('Usage.metrics.inputTokens'))}
          {usage.cachedInputTokens ? field('cached', t('Usage.metrics.cachedInputTokens')) : null}
          {field('output', t('Usage.metrics.outputTokens'))}
          <output aria-live="polite" className="font-medium">
            {amount === null
              ? t('Dot.enterRates')
              : fmt.number(amount, { style: 'currency', currency: 'USD', maximumSignificantDigits: 8 })}
          </output>
        </fieldset>
      ) : (
        <p>{t('Dot.noEstimate')}</p>
      )}
    </details>
  );
}
