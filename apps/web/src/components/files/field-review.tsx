'use client';
import {LocalDraft} from '../local-draft';
import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import {
  reviewValues, validReviewAmounts,
  reviewInput,
  reviewField,
  resourceIdSchema,
  type ReviewField,
  type ReviewedValues,
  type ApiError,
} from '@overdot/core';
import { post } from '@/lib/http-client';
import { Button } from '../ui/button';
import { Input } from '../ui/fields';
import { useFlow } from '../flows';

export type FieldTools = {
  agents: { id: string; name: string; knowledge: boolean }[];
  records: { id: string; file: string; page: number; name: string; fields: ReviewedValues }[];
};
const fresh: ReviewField = { label: '', column: 1, kind: 'text', minimum: '', checked: false, correction: '' };
const select = 'min-w-0 w-full rounded-lg border bg-background px-2 py-2 text-sm';
export function FieldReview({
  tools,
  file,
  project,
  page,
  digest,
  text,
  ocr,
}: {
  tools: FieldTools;
  file: string;
  project: string;
  page: number;
  digest: string;
  text: string;
  ocr: boolean;
}) {
  const t = useTranslations('Fields'),
    all = useTranslations();
  const [fields, set] = useState<ReviewField[]>([fresh]);
  const [name, title] = useState('');
  const [error, fail] = useState<ApiError>();
  const [busy, start] = useTransition();
  const router = useRouter();
  const input = { file, project, page, digest, name, fields };
  const values = reviewValues(text, fields, ocr);
  const count = values.filter(v=>v.state==="validated"||v.state==="corrected").length;
  const ready = values.every((v) => ['validated', 'corrected'].includes(v.state));
  function save() {
    const data = reviewInput.safeParse({ ...input, id: crypto.randomUUID() });
    if (!data.success) return fail('invalid');
    start(async () => {
      const result = await post('/api/files/reviews', data.data, resourceIdSchema);
      if ('error' in result) return fail(result.error);
      fail(undefined);
      set([fresh]);
      title('');
      router.refresh();
    });
  }
  return (
    <details className="rounded-xl border bg-background p-4 text-sm">
      <summary className="cursor-pointer font-semibold">{t('title')}</summary>
      <div className="mt-4 grid min-w-0 gap-4">
        <p className="text-muted-foreground">{t('hint')}</p>
        <LocalDraft canSave={reviewInput.safeParse({...input,id:file}).success} slot={['review',project,file,digest,page].join(':')} value={JSON.stringify({name,fields})} disabled={busy} restore={value=>{
          const saved=JSON.parse(value);
          const data=reviewInput.safeParse({file,project,page,digest,id:crypto.randomUUID(),name:saved.name,fields:saved.fields});
          if(!data.success)return false;
          title(data.data.name);set(data.data.fields.map(field=>({...field,checked:false})));return true;
        }}/>
        <a className="underline" href={'/workspace/map?project=' + project}>
          {all('Workspace.map')} ↗
        </a>
        <label>
          {t('use')}
          <select
            className={select}
            value=""
            onChange={(e) => {
              const row = tools.records.find((r) => r.id === e.target.value);
              if (row) {
                title(row.name);
                set(
                  row.fields.map(({ label, column, kind, minimum }) => ({
                    ...fresh,
                    label,
                    column,
                    kind,
                    minimum,
                  })),
                );
              }
            }}
          >
            <option value="">—</option>
            {tools.records.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} · {r.page}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('name')}
          <Input value={name} onChange={(e) => title(e.target.value)} maxLength={64} />
        </label>
        {fields.length===1 && !fields[0]?.label && !fields[0]?.correction && (
          <Button variant="outline" type="button" onClick={()=>{
            const base=all('Factory.base');
            if(!name)title(all('Factory.invoice'));
            set([{...fresh,label:base,kind:'amount'}, {...fresh,label:all('Factory.total'),kind:'amount',minimum:base}]);
          }}>{all('Factory.invoice')} · {all('Factory.total')} ≥ {all('Factory.base')}</Button>
        )}
        <div className="grid gap-2 rounded-xl bg-muted p-3" role="status">
          <strong>{all('Factory.verified')} · {count}/{values.length}</strong>
          <div className="flex gap-1" aria-hidden>{values.map((v,i)=>
            <span key={i} className={'h-2 flex-1 rounded-full '+(v.issue?'bg-danger':v.checked?'bg-primary':'bg-muted-foreground/30')}/>
          )}</div>
          {values.map((v,i)=>v.minimum&&<p key={i} className="tabular-nums">
            {v.issue?'!':'✓'} {v.label} ({v.value||'—'}) ≥ {v.minimum} ({values.find(b=>b.label===v.minimum)?.value||'—'})
          </p>)}
        </div>
        {values.map((row, i) => {
          const edit = (patch: Partial<ReviewField>) =>
            set(
              fields.map((f, n) =>
                i === n
                  ? { ...f, checked: false, ...patch }
                  : patch.label !== undefined && f.minimum === row.label && row.label
                    ? { ...f, minimum: patch.label, checked: false }
                    : f,
              ),
            );
          return (
            <fieldset key={i} className="grid min-w-0 gap-2 rounded-xl border p-3">
              <legend className="px-2 font-semibold">
                {i + 1} · {t(row.issue ?? row.state)}
              </legend>
              <div className="grid gap-2 sm:grid-cols-3">
                <label>
                  {t('label')}
                  <Input
                    maxLength={64}
                    value={row.label}
                    onChange={(e) => edit({ label: e.target.value, correction: '' })}
                  />
                </label>
                <label>
                  {t('column')}
                  <Input
                    type="number"
                    min={1}
                    max={12}
                    value={row.column}
                    onChange={(e) => edit({ column: Number(e.target.value), correction: '' })}
                  />
                </label>
                <label>
                  {t('method')}
                  <select
                    className={select}
                    value={row.kind}
                    onChange={(e) => edit({ kind: reviewField.shape.kind.parse(e.target.value), minimum: '' })}
                  >
                    {reviewField.shape.kind.options.map((k) => (
                      <option value={k} key={k}>
                        {t(k)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {row.kind === 'amount' && (
                <label>
                  {t('minimum')}
                  <select
                    className={select}
                    value={row.minimum}
                    onChange={(e) => edit({ minimum: e.target.value })}
                  >
                    <option value="">—</option>
                    {fields.map((f, n) =>
                      n !== i && f.label && f.kind === 'amount' ? <option key={n}>{f.label}</option> : null,
                    )}
                  </select>
                </label>
              )}
              {row.kind==='amount'&&row.issue==='ambiguous'&&<p role="status">{all('Factory.amountHelp')}</p>}
              {row.evidence.map((e) => (
                <p key={e.line} className="whitespace-pre-wrap break-all text-xs text-muted-foreground">
                  {page} · {e.line} · {e.source}
                </p>
              ))}
              <output className="break-all font-medium">
                {t('value')} · {row.value || '—'}
              </output>
              <label>
                {t('correction')}
                <Input
                  value={row.correction}
                  maxLength={160}
                  onChange={(e) => edit({ correction: e.target.value })}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={row.checked}
                  disabled={!!row.issue}
                  onChange={(e) => edit({ checked: e.target.checked })}
                />{' '}
                {t('check')}
              </label>
              {fields.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() =>
                    set(
                      fields
                        .filter((_, n) => n !== i)
                        .map((f) => (f.minimum === row.label ? { ...f, minimum: '', checked: false } : f)),
                    )
                  }
                >
                  {t('remove')}
                </Button>
              )}
            </fieldset>
          );
        })}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={fields.length >= 16}
            onClick={() => set([...fields, fresh])}
          >
            {t('add')}
          </Button>
          <Button type="button" disabled={!ready || busy || !name.trim()} onClick={save}>
            {all('Common.save')}
          </Button>
        </div>
        {error && <p role="alert">{all(`Errors.${error}`)}</p>}
        {tools.records
          .filter((r) => r.file === file && r.page === page)
          .map((r) => (
            <Saved key={r.id} record={r} agents={tools.agents} />
          ))}
      </div>
    </details>
  );
}
function Saved({ record, agents }: { record: FieldTools['records'][number]; agents: FieldTools['agents'] }) {
  const t = useTranslations('Fields');
  const [first, one] = useState(''),
    [next, two] = useState(''),
    [agent, pick] = useState(agents[0]?.id ?? ''),
    [other, second] = useState(agent);
  const flow = useFlow();
  const all = useTranslations();
  const [include, share] = useState(false);
  const safe = validReviewAmounts(record.fields);
  const canShare = agents.some((a) => a.id === agent && a.knowledge);
  const [requestId] = useState(() => crypto.randomUUID());
  const [done, finish] = useState('');
  return (
    <details className="min-w-0 border-t pt-2">
      <summary className="cursor-pointer font-medium">
        {record.name} · {record.page}
      </summary>
      <div className="mt-3 grid min-w-0 gap-2">
        {!safe&&<p role="alert">{all("Factory.recheck")}</p>}
        {record.fields.map((f) => (
          <p className="break-all" key={f.label}>
            {f.label} · {f.value} · {t(f.state)}
          </p>
        ))}
        <div className="flex gap-4">
          {['json', 'csv', 'xlsx'].map((format) => (
            <a key={format} className="underline" href={`/api/files/reviews?id=${record.id}&format=${format}`}>
              {format.toUpperCase()}
            </a>
          ))}
        </div>
        {(
          [
            ['first', agent, pick, first, one],
            ['next', other, second, next, two],
          ] as const
        ).map(([k, id, choose, text, edit]) => (
          <div key={k} className="grid gap-1">
            <label>
              {t(k)}
              <select
                className={select}
                value={id}
                onChange={(e) => {
                  if (k === 'first') share(false);
                  choose(e.target.value);
                }}
              >
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <Input aria-label={t(k)} value={text} onChange={(e) => edit(e.target.value)} />
          </div>
        ))}
        {canShare && (
          <label>
            <input type="checkbox" checked={include} onChange={(e) => share(e.target.checked)} />{' '}
            {all('Knowledge.include')} · {t('first')}
          </label>
        )}
        {done ? (
          <a className="underline" href={'/workspace/tasks#flow-' + done}>
            {t('first')} ↗
          </a>
        ) : (
          <Button
            type="button"
            className="h-auto whitespace-normal"
            disabled={!safe || !agent || !first.trim() || !next.trim() || flow.pending}
            onClick={() =>
              flow.run(
                {
                  action: 'chain',
                  id: requestId,
                  agent,
                  reviewId: record.id,
                  includeKnowledge: canShare && include,
                  steps: [
                    { prompt: first, review: false },
                    { prompt: next, executor: other, review: true },
                  ],
                },
                finish,
              )
            }
          >
            {t('run')}
          </Button>
        )}
        {flow.error}
      </div>
    </details>
  );
}
