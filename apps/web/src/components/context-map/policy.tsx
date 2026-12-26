'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { resourceIdSchema, type ApiError, type ContextPolicy } from '@overdot/core';
import { post } from '@/lib/http-client';
import { Button } from '../ui/button';
import { Input } from '../ui/fields';

export function ReferencePolicy({
  policy,
  notes,
}: {
  policy: ContextPolicy;
  notes: { id: string; title: string; version: number }[];
}) {
  const t = useTranslations('ReferencePolicy'),
    all = useTranslations();
  const [limit, cap] = useState(policy.limit);
  const [rules, change] = useState(policy.rules.filter((r) => notes.some((n) => n.id === r.id)));
  const [busy, start] = useTransition(),
    router = useRouter();
  const [error, set] = useState<ApiError>();
  return (
    <details className="min-w-0 rounded-xl border bg-card p-4 text-sm">
      <summary className="cursor-pointer font-semibold">
        {t('title')} · v{policy.version}
      </summary>
      <p className="my-3 text-muted-foreground">{t('hint')}</p>
      <label>
        {t('limit')}
        <Input type="number" min={128} max={24000} value={limit} onChange={(e) => cap(Number(e.target.value))} />
      </label>
      {notes.map((n) => {
        const r = rules.find((p) => p.id === n.id);
        const stale = r && r.version !== n.version;
        return (
          <label key={n.id} className="my-3 flex flex-wrap items-center justify-between gap-2">
            <span className="min-w-0 break-all">
              {n.title} · v{n.version} {stale && t('stale')}
            </span>
            <select
              className="rounded-lg border bg-background p-2"
              value={stale ? 'stale' : (r?.mode ?? 'auto')}
              onChange={(e) => {
                const others = rules.filter((p) => p.id !== n.id);
                const mode = e.target.value;
                change(
                  mode === 'prefer' || mode === 'exclude'
                    ? [...others, { id: n.id, version: n.version, mode }]
                    : others,
                );
              }}
            >
              {stale && (
                <option disabled value="stale">
                  {t('stale')}
                </option>
              )}
              {(['auto', 'prefer', 'exclude'] as const).map((k) => (
                <option key={k} value={k}>
                  {t(k)}
                </option>
              ))}
            </select>
          </label>
        );
      })}
      <Button
        disabled={
          busy ||
          rules.filter((r) => r.mode === 'prefer').length > 3 ||
          rules.some((r) => !notes.some((n) => n.id === r.id && n.version === r.version))
        }
        onClick={() =>
          start(async () => {
            const result = await post('/api/reference-policy', { ...policy, rules, limit }, resourceIdSchema);
            if ('error' in result) return set(result.error);
            router.refresh();
          })
        }
      >
        {all('Common.save')}
      </Button>
      {error && <p role="alert">{all(`Errors.${error}`)}</p>}
    </details>
  );
}
