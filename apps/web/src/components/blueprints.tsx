'use client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { blueprint, blueprintExport, blueprintSteps, portableBlueprint, type Blueprint } from '@overdot/core';
import type { blueprintView } from '@overdot/db/workspace';
import { Button } from './ui/button';
import { Input, Textarea } from './ui/fields';
import { useFlow } from './flows';
import { AtlasSteps } from './atlas-steps';

const select = 'block w-full min-w-0 rounded-lg border bg-background p-2';
type View = Awaited<ReturnType<typeof blueprintView>>;
type RecordRow = View['records'][number];
export function Blueprints({
  data,
  agents,
  skills,
  source,
}: {
  data: View;
  agents: { id: string; name: string }[];
  skills: { id: string; version: number; name: string }[];
  source?: string;
}) {
  const t = useTranslations('Blueprint'),
    all = useTranslations();
  const flow = useFlow();
  function example(topic: Blueprint['topic'], count = 2): Blueprint {
    return {
      topic,
      format: 'markdown',
      cap: 12,
      name: t(topic),
      description: t(`${topic}Prompt` as const),
      steps: Array.from({ length: count }, (_, i) => ({
        role: i ? all('Handoff.reviewer') : t(topic),
        prompt: (i ? t('verify') : t(`${topic}Prompt` as const)) + ' $input',
        review: i > 0,
        independent: false,
        expect: '',
        manual: false,
      })),
    };
  }
  function from(id?: string) {
    const found = data.sources.find((r) => r.id === id);
    if (!found) return example('documents');
    const draft = example('documents', found.plan.length);
    return {
      ...draft,
      name: '',
      description: '',
      cap: found.requestCap,
      steps: draft.steps.map((s, i) => {
        const step = found.plan[i]!;
        return {
          ...s,
          review: i > 0 && step.review,
          independent: !!step.independent,
          source: step.source,
          expect: step.expect ?? '',
          prompt: step.prompt,
        };
      }),
    };
  }
  const [origin, link] = useState(data.sources.find((r) => r.id === source)?.id);
  const [draft, set] = useState<Blueprint>(() => from(source));
  const [active, choose] = useState<RecordRow>();
  const [invalid, warn] = useState(false);
  const [input, fill] = useState('');
  const [file, review] = useState('');
  const [bindings, assign] = useState<string[]>([]);
  const [launchId, request] = useState('');
  const [created, finish] = useState('');
  const [consent, allow] = useState(false);
  const mapped = draft.steps.map((_, n) => bindings[n] ?? agents[0]?.id ?? '');
  function load(spec: Blueprint, item?: RecordRow, original?: string) {
    link(original);
    set(spec);
    choose(item);
    warn(false);
    allow(false);
    fill('');
    review('');
    assign([]);
    finish('');
    request(crypto.randomUUID());
  }
  const patch = (n: number, change: Partial<Blueprint['steps'][number]>) => {
    set({ ...draft, steps: draft.steps.map((s, i) => (i === n ? { ...s, ...change } : s)) });
    allow(false);
  };
  const saved = !!active && JSON.stringify(active.definition) === JSON.stringify(draft);
  const parsed = blueprint.safeParse(draft);
  const preview = blueprintSteps(draft, mapped, input);
  return (
    <details
      id="blueprints"
      open={!!source}
      className="mx-auto mt-5 w-full min-w-0 max-w-260 rounded-2xl border bg-card p-5 text-sm"
    >
      <summary className="cursor-pointer text-lg font-semibold">
        {t('title')} · {data.records.length}
      </summary>
      <div className="mt-4 grid min-w-0 gap-4">
        <p className="text-muted-foreground">{t('safety')}</p>
        <div className="grid gap-3 md:grid-cols-3">
          <label>
            {t('example')}
            <select
              value=""
              className={select}
              onChange={(e) => load(example(blueprint.shape.topic.parse(e.target.value)))}
            >
              <option value="" disabled>
                —
              </option>
              {blueprint.shape.topic.options.map((k) => (
                <option key={k} value={k}>
                  {t(k)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('source')}
            <select
              className={select}
              value={origin ?? ''}
              onChange={(e) => load(from(e.target.value), undefined, e.target.value || undefined)}
            >
              <option value="">—</option>
              {data.sources.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.plan[0]?.prompt.slice(0, 72)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('title')}
            <select
              className={select}
              value={active ? active.id + '-' + active.revision : ''}
              onChange={(e) => {
                const r = data.records.find((item) => item.id + '-' + item.revision === e.target.value);
                if (r) load(r.definition, r);
              }}
            >
              <option disabled value="">
                —
              </option>
              {data.records.map((r) => (
                <option key={r.id + '-' + r.revision} value={r.id + '-' + r.revision}>
                  {r.definition.name} · v{r.revision}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <label>
            {t('import')}
            <input
              className="block max-w-full"
              type="file"
              accept=".json"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                try {
                  if (file.size > 8192) return warn(true);
                  const item = blueprintExport.parse(JSON.parse(await file.text()));
                  const base = example(item.topic, item.steps.length);
                  load({
                    ...base,
                    cap: item.cap,
                    format: item.format,
                    steps: base.steps.map((s, i) => ({ ...s, ...item.steps[i]!, review: i > 0 })),
                  });
                } catch {
                  warn(true);
                }
              }}
            />
          </label>
          {parsed.success && (
            <a
              className="underline"
              download="blueprint.json"
              href={
                'data:application/json;charset=utf-8,' +
                encodeURIComponent(JSON.stringify(portableBlueprint(parsed.data)))
              }
            >
              {t('export')}
            </a>
          )}
          {active && (
            <Button variant="outline" onClick={() => load(draft)}>
              {t('duplicate')}
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">{t('privacy')}</p>
        {invalid && <p role="alert">{all('Errors.invalid')}</p>}
        <label>
          {t('name')}
          <Input value={draft.name} maxLength={80} onChange={(e) => set({ ...draft, name: e.target.value })} />
        </label>
        <label>
          {t('description')}
          <Textarea
            maxLength={300}
            value={draft.description}
            onChange={(e) => set({ ...draft, description: e.target.value })}
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            {t('cap')}
            <Input
              value={draft.cap}
              type="number"
              min={1}
              max={48}
              onChange={(e) => set({ ...draft, cap: Number(e.target.value) })}
            />
          </label>
          <label>
            {t('format')}
            <select
              className={select}
              value={draft.format}
              onChange={(e) => set({ ...draft, format: e.target.value === 'text' ? 'text' : 'markdown' })}
            >
              <option value="text">{all('Fields.text')}</option>
              <option value="markdown">Markdown</option>
            </select>
          </label>
        </div>
        <h3 className="font-semibold">{t('steps')}</h3>
        <AtlasSteps labels={draft.steps.map((s) => s.role)} current={-1} />
        <p>{t('variable')}</p>
        <div className="grid min-w-0 gap-3 lg:grid-cols-2">
          {draft.steps.map((s, i) => (
            <fieldset key={i} className="grid min-w-0 content-start gap-3 rounded-xl border p-4">
              <legend>{all('Flow.step', { number: i + 1 })}</legend>
              <label>
                {t('role')}
                <Input value={s.role} maxLength={60} onChange={(e) => patch(i, { role: e.target.value })} />
              </label>
              <label>
                {all('Tasks.objective')}
                <Textarea
                  value={s.prompt}
                  maxLength={1200}
                  onChange={(e) => patch(i, { prompt: e.target.value })}
                />
              </label>
              <label>
                {all('Learn.skill')}
                <select
                  className={select}
                  value={s.skill?.id ?? ''}
                  onChange={(e) => {
                    const skill = skills.find((r) => r.id === e.target.value);
                    patch(i, { skill: skill ? { id: skill.id, version: skill.version } : undefined });
                  }}
                >
                  <option value="">—</option>
                  {skills.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.name} · v{k.version}
                    </option>
                  ))}
                </select>
              </label>
              {s.skill && (
                <span>
                  {all('Learn.skill')} · {s.skill.id.slice(0, 8)} v{s.skill.version}
                </span>
              )}
              <label>
                {all('CaseBook.expected')}
                <Input value={s.expect} maxLength={120} onChange={(e) => patch(i, { expect: e.target.value })} />
              </label>
              {!!i && (
                <>
                  <label>
                    {all('Fields.source')}
                    <select
                      className={select}
                      value={s.source ?? i}
                      onChange={(e) => patch(i, { source: Number(e.target.value) })}
                    >
                      {draft.steps.slice(0, i).map((prior, j) => (
                        <option key={j} value={j + 1}>
                          {j + 1} · {prior.role}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={s.review}
                      onChange={(e) => patch(i, { review: e.target.checked })}
                    />{' '}
                    {t('review')}
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={s.independent}
                      onChange={(e) => patch(i, { independent: e.target.checked })}
                    />{' '}
                    {t('independent')}
                  </label>
                </>
              )}
              <label>
                <input
                  type="checkbox"
                  checked={s.manual}
                  onChange={(e) => patch(i, { manual: e.target.checked })}
                />{' '}
                {t('manual')}
              </label>
            </fieldset>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={draft.steps.length >= 8}
            onClick={() => set({ ...draft, steps: [...draft.steps, example(draft.topic).steps[1]!] })}
          >
            {t('add')}
          </Button>
          <Button
            variant="outline"
            disabled={draft.steps.length <= 2}
            onClick={() => set({ ...draft, steps: draft.steps.slice(0, -1) })}
          >
            {all('Fields.remove')}
          </Button>
          <Button
            disabled={flow.pending || !parsed.success || saved}
            onClick={() => {
              if (!parsed.success) return;
              const revision = active?.revision ?? 0;
              flow.run(
                {
                  action: 'saveBlueprint',
                  definition: parsed.data,
                  source: origin,
                  id: active?.id ?? crypto.randomUUID(),
                  revision,
                },
                (id) => load(parsed.data, { id, definition: parsed.data, revision: revision + 1 }),
              );
            }}
          >
            {all('Common.save')} · v{(active?.revision ?? 0) + 1}
          </Button>
        </div>
        {!parsed.success && <p role="status">{all('Errors.invalid')}</p>}
        {active && saved && (
          <div className="grid min-w-0 gap-3 rounded-xl border bg-sidebar p-4">
            <label>
              {all('CaseBook.prompt')} · $input
              <Textarea
                value={input}
                maxLength={1000}
                onChange={(e) => {
                  allow(false);
                  fill(e.target.value);
                }}
              />
            </label>
            <label>
              {all('Fields.title')}
              <select
                value={file}
                className={select}
                onChange={(e) => {
                  allow(false);
                  review(e.target.value);
                }}
              >
                <option value="">—</option>
                {data.reviews.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} · {r.page} · {r.id.slice(0, 8)}
                  </option>
                ))}
              </select>
            </label>
            {preview?.map((s, i) => (
              <label key={i} className="break-all">
                {i + 1} · {s.prompt}
                <select
                  className={select}
                  value={mapped[i]}
                  onChange={(e) => {
                    allow(false);
                    assign(mapped.map((a, n) => (i === n ? e.target.value : a)));
                  }}
                >
                  {agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <label>
              <input type="checkbox" checked={consent} onChange={(e) => allow(e.target.checked)} />{' '}
              {all('CaseBook.confirm')}
            </label>
            {created ? (
              <a className="underline" href={'/workspace/tasks#flow-' + created}>
                {t('run')} ↗
              </a>
            ) : (
              <Button
                disabled={flow.pending || !consent || !input.trim() || !agents.length}
                onClick={() =>
                  flow.run(
                    {
                      action: 'useBlueprint',
                      template: active.id,
                      revision: active.revision,
                      id: launchId,
                      input,
                      agents: mapped,
                      reviewId: file || undefined,
                      confirm: true,
                    },
                    finish,
                  )
                }
              >
                {t('run')}
              </Button>
            )}
          </div>
        )}
        {flow.error}
      </div>
    </details>
  );
}
