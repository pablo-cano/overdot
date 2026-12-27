'use client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { comparisonKey, compareModels, type ModelRecord, type RatePair, type Preference } from '@overdot/core';
import { Input } from './ui/fields';

export function ModelAdvice({ records }: { records: ModelRecord[] }) {
  const t = useTranslations('ModelAdvice'),
    common = useTranslations();
  const [chosen, pick] = useState(''),
    [preference, prefer] = useState<Preference>('quality');
  const [rates, change] = useState<Record<string, RatePair>>({});
  const groups = [...new Map(records.map((r) => [comparisonKey(r), r])).entries()];
  const key = chosen || groups[0]?.[0] || '';
  const { rows, suggested } = compareModels(records, key, preference, rates);
  return (
    <details className="min-w-0 rounded-2xl border bg-card p-5 text-sm" id="model-advice">
      <summary className="cursor-pointer text-lg font-semibold">{t('title')}</summary>
      <div className="mt-4 grid min-w-0 gap-4">
        <p className="text-muted-foreground">{t('hint')}</p>
        {!!groups.length && (
          <label>
            {common('CaseBook.category')}
            <select
              className="block w-full rounded-lg border bg-background p-2"
              value={key}
              onChange={(e) => pick(e.target.value)}
            >
              {groups.map(([id, r]) => (
                <option key={id} value={id}>
                  {common('CaseBook.agent')} {r.agent.slice(0, 8)} · {r.category} · {r.id.slice(0, 8)} v{r.revision}{' '}
                  · {r.language} · {r.config.slice(0, 6)}
                  {r.project ? ' · ' + common('CaseBook.project') + ' ' + r.project.slice(0, 8) : ''}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="flex flex-wrap gap-4">
          {(['quality', 'speed', 'cost'] as const).map((k) => (
            <label key={k}>
              <input type="radio" name="preference" checked={preference === k} onChange={() => prefer(k)} /> {t(k)}
            </label>
          ))}
        </div>
        <div className="grid min-w-0 gap-3 md:grid-cols-2">
          {rows.map((row) => (
            <article key={row.name} className="grid min-w-0 gap-2 rounded-xl border p-4 [overflow-wrap:anywhere]">
              <h3 className="font-semibold">
                {row.name} · {t(row.real ? 'observed' : 'local')}
              </h3>
              <p>
                {t('sample')} {row.count} · {t('completed')} {row.complete} · {common('CaseBook.pass')} {row.passed}
                /{row.complete} · {common('CaseBook.unknown')} {row.count-row.complete}
              </p>
              <p>
                {t('speed')} {row.speed?.toFixed(0) ?? '—'} ms · {common('Cases.tokens')}{' '}
                {row.tokens?.toFixed(0) ?? '—'}
              </p>
              {row.real && (
                <fieldset className="grid min-w-0 gap-2 sm:grid-cols-2">
                  <legend>{t('rates')}</legend>
                  {(['input', 'output'] as const).map((k) => (
                    <label key={k}>
                      {t(k)}
                      <Input
                        inputMode="decimal"
                        value={rates[row.name]?.[k] ?? ''}
                        onChange={(e) =>
                          change({
                            ...rates,
                            [row.name]: {
                              ...(rates[row.name] ?? { input: '', output: '' }),
                              [k]: e.target.value.replace(',', '.'),
                            },
                          })
                        }
                      />
                    </label>
                  ))}
                </fieldset>
              )}
              <p>
                {t('cost')} · {row.cost === null ? '—' : '≈ $' + row.cost.toFixed(7)}
              </p>
            </article>
          ))}
        </div>
        <p role="status" className="rounded-lg bg-sidebar p-3">
          {suggested ? t('recommend') + ' · ' + suggested + ' · ' + t(preference) : t('none')}
        </p>
      </div>
    </details>
  );
}
