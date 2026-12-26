import { getTranslations } from 'next-intl/server';
import { inspection, projectPolicy } from '@overdot/db/workspace';
import type { MapFocus } from '@overdot/core';
import { getDatabase } from '@/server/context';
import { ReferencePolicy } from './policy';

export async function Inspector({ owner, focus }: { owner: string; focus: MapFocus }) {
  if (focus.kind === 'project') {
    const data = await projectPolicy(getDatabase(), owner, focus.id);
    return data ? <ReferencePolicy {...data} key={data.policy.version} /> : null;
  }
  if (focus.kind === 'agent') return null;
  const rows = await inspection(getDatabase(), owner, focus.kind, focus.id);
  const t = await getTranslations('ReferencePolicy'),
    all = await getTranslations();
  return (
    <details className="min-w-0 rounded-2xl border bg-card p-5 text-sm">
      <summary className="cursor-pointer font-semibold">
        {t('title')} · {rows.length}
      </summary>
      <p className="my-3 text-muted-foreground">{t('prepared')}</p>
      {rows.map((r) => (
        <section className="grid gap-2 border-t py-3" key={r.id + r.attempt}>
          <h3 className="font-semibold">
            {r.id.slice(0, 8)} · #{r.attempt} · {t('requests')} {r.requests}
          </h3>
          <p>
            {r.instructions && t('instructions')} · {all('Learn.skill')} {r.skills.join(', ') || '—'} ·{' '}
            {all('Files.heading')} {r.files}
          </p>
          {r.pages?.map((p, i) => (
            <p key={i}>
              {all('Fields.page')} {p.pages.join(', ')} · {t('overflow')} {p.omitted?.join(', ') || '—'}
            </p>
          ))}
          {r.selection && (
            <>
              <p>
                {t('limit')} · {r.selection.used} / {r.selection.limit}
              </p>
              {r.selection.sources?.map((s) => (
                <p key={s.id}>
                  {s.id.slice(0, 8)} v{s.version} · {t(s.preferred ? 'preferred' : 'ranked')}
                </p>
              ))}
              <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {(['preferred', 'ranked', 'overflow', 'duplicate', 'excluded', 'stale', 'conflict'] as const).map(
                  (k) => (
                    <div key={k} className="flex items-center justify-between gap-2 rounded-lg bg-sidebar p-2">
                      <dt>{t(k)}</dt>
                      <dd>{r.selection![k]}</dd>
                    </div>
                  ),
                )}
              </dl>
            </>
          )}
        </section>
      ))}
    </details>
  );
}
