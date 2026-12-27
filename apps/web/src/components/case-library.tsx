'use client';
import { caseChange, portableCase } from '@overdot/core';
import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { caseLibrary } from '@overdot/db/workspace';
import { useTool } from './studio-tools';
import { Button } from './ui/button';
import { Textarea } from './ui/fields';

type Library = Awaited<ReturnType<typeof caseLibrary>>;
type Option = { id: string; name: string };
export function CaseLibrary({
  data,
  agents,
  projects,
  skills,
}: {
  data: Library;
  agents: Option[];
  projects: Option[];
  skills: Option[];
}) {
  const t = useTranslations('CaseBook'),
    all = useTranslations(),
    tool = useTool();
  const empty = {
    id: '',
    revision: 0,
    agent: agents[0]?.id ?? '',
    project: null,
    sample: { category: '', prompt: '', expected: '', evidence: '', forbidden: '' },
  };
  const [draft, set] = useState<Library['records'][number]>(empty);
  const [selected, pick] = useState<string[]>([]);
  const [agent, choose] = useState(empty.agent);
  const [consent, allow] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const [size, resize] = useState(4);
  const [requestCap, budget] = useState(16);
  const [parallelism, slots] = useState(1);
  const [reference, compare] = useState('');
  const [fileError, warn] = useState(false);
  const [filter, search] = useState('');
  const current = data.records.filter((row, i) => data.records.findIndex((r) => r.id === row.id) === i);
  const sample = draft.sample;
  const select = 'w-full min-w-0 rounded-lg border bg-background p-2';
  const options = (items: Option[]) =>
    items.map((a) => (
      <option key={a.id} value={a.id}>
        {a.name}
      </option>
    ));
  const cases = current
    .filter((r) => selected.includes(r.id + '-' + r.revision))
    .map(({ id, revision }) => ({ id, revision }));
  const history = data.history.filter((r) => r.agent === agent);
  const suites = Array.from(new Set(history.map((r) => r.suite)));
  const comparisons = history.map((r) => {
    if (!reference) return r;
    const base = history.find(
      (old) =>
        old.suite === reference &&
        old.id === r.id &&
        old.revision === r.revision &&
        old.language === r.language,
    );
    return {
      ...r,
      change: base && reference !== r.suite ? caseChange(base.pass, r.pass) : caseChange(null, r.pass),
    };
  });
  const latest = comparisons.filter((r) => r.suite === suites[0]);
  const portable = portableCase.safeParse({
    version: 1,
    sample: {
      category: sample.category,
      prompt: sample.prompt,
      expected: sample.expected,
      forbidden: sample.forbidden,
      evidence: sample.evidence,
    },
  });
  return (
    <details id="cases" className="min-w-0 rounded-2xl border bg-card p-5 text-sm">
      <summary className="cursor-pointer text-lg font-semibold">
        {t('title')} · {current.length}
      </summary>
      <div className="mt-4 grid min-w-0 gap-4 md:grid-cols-2">
        <section className="grid min-w-0 content-start gap-3">
          {data.patterns.map(row=><div key={row.task} className="grid gap-2 rounded-xl border p-3 [overflow-wrap:anywhere]">
            <a className="underline" href={'/workspace/tasks/'+row.task}>{row.category} · ×{row.hits} · {row.expected}</a>
            <Button variant="outline" onClick={()=>set({...empty,agent:row.agent,project:row.project,
              sample:{...empty.sample,category:row.category,prompt:row.prompt,expected:row.expected,evidence:row.expected,
                source:{lane:'task',id:row.task}}})}>{all('Signals.draft')}</Button>
          </div>)}
          <Button variant="outline" onClick={() => picker.current?.click()}>
            {t('importCase')}
          </Button>
          <input
            hidden
            ref={picker}
            type="file"
            accept=".json,application/json"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              try {
                if (file.size > 32768) throw Error();
                const parsed = portableCase.parse(JSON.parse(await file.text()));
                set({ ...empty, sample: parsed.sample });
                warn(false);
              } catch {
                warn(true);
              }
            }}
          />
          {fileError && <p role="alert">{t('invalidFile')}</p>}
          {portable.success && (
            <a
              className="underline"
              download="case.json"
              href={
                'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(portable.data))
              }
            >
              {t('exportCase')}
            </a>
          )}
          <label>
            {t('from')}
            <select
              className={select}
              value={sample.source?.id ?? ''}
              onChange={(e) => {
                const row = data.originals.find((r) => r.id === e.target.value);
                set(
                  row
                    ? {
                        ...empty,
                        agent: row.agent,
                        project: row.project,
                        sample: {
                          ...empty.sample,
                          prompt: row.prompt,
                          evidence: row.reply,
                          source: { lane: row.lane, id: row.id },
                        },
                      }
                    : empty,
                );
              }}
            >
              <option value="">{t('new')}</option>
              {data.originals.map((r) => (
                <option value={r.id} key={r.id}>
                  {r.prompt.slice(0, 70)}
                </option>
              ))}
            </select>
          </label>
          <p className="text-muted-foreground">{t('preview')}</p>
          <label>
            {t('agent')}
            <select
              className={select}
              disabled={!!sample.source}
              value={draft.agent}
              onChange={(e) => set({ ...draft, agent: e.target.value })}
            >
              {options(agents)}
            </select>
          </label>
          <label>
            {t('project')}
            <select
              className={select}
              disabled={!!sample.source}
              value={draft.project ?? ''}
              onChange={(e) => set({ ...draft, project: e.target.value || null })}
            >
              <option value="">—</option>
              {options(projects)}
            </select>
          </label>
          <label>
            {all('Learn.skill')}
            <select
              className={select}
              value={sample.skill ?? ''}
              onChange={(e) => set({ ...draft, sample: { ...sample, skill: e.target.value || undefined } })}
            >
              <option value="">—</option>
              {options(skills)}
            </select>
          </label>
          {(['category', 'prompt', 'expected', 'forbidden', 'evidence'] as const).map((k) => (
            <label key={k}>
              {t(k)}
              <Textarea
                rows={2}
                maxLength={{ category: 60, prompt: 1200, evidence: 480, expected: 300, forbidden: 300 }[k]}
                value={sample[k] ?? ''}
                onChange={(e) => set({ ...draft, sample: { ...sample, [k]: e.target.value } })}
              />
            </label>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={
                tool.busy ||
                !sample.category.trim() ||
                !sample.expected.trim() ||
                !sample.prompt.trim() ||
                !sample.evidence.trim()
              }
              onClick={() =>
                tool.send(
                  {
                    ...draft,
                    action: 'saveCase',
                    id: draft.id || crypto.randomUUID(),
                    project: draft.project ?? undefined,
                  },
                  () => {
                    set(empty);
                    allow(false);
                    pick([]);
                  },
                )
              }
            >
              {all('Common.save')} · v{draft.revision + 1}
            </Button>
            <Button variant="outline" onClick={() => set(empty)}>
              {t('new')}
            </Button>
          </div>
        </section>
        <section className="grid min-w-0 content-start gap-3">
          <input
            type="search"
            className={select}
            aria-label={all('Common.searchOptions')}
            placeholder={all('Common.searchOptions')}
            value={filter}
            onChange={(e) => search(e.target.value)}
          />
          <div className="grid gap-2 sm:grid-cols-3">
            {(
              [
                ['limit', size, resize, 12],
                ['requestCap', requestCap, budget, 48],
                ['parallelism', parallelism, slots, 4],
              ] as const
            ).map(([key, value, change, max]) => (
              <label key={key}>
                {t(key)}
                <select
                  className={select}
                  value={value}
                  onChange={(e) => {
                    allow(false);
                    change(Number(e.target.value));
                  }}
                >
                  {Array.from({ length: max }, (_, i) => (
                    <option key={i} value={i + 1}>
                      {i + 1}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          {current.map((r) => {
            const key = r.id + '-' + r.revision;
            const tags = [
              r.sample.category,
              agents.find((a) => a.id === r.agent)?.name,
              projects.find((p) => p.id === r.project)?.name,
              skills.find((s) => s.id === r.sample.skill)?.name,
            ]
              .filter(Boolean)
              .join(' · ');
            if (!selected.includes(key) && !tags.toLowerCase().includes(filter.toLowerCase())) return null;
            return (
              <article className="grid gap-1 rounded-xl border p-3 break-words" key={key}>
                <label>
                  <input
                    type="checkbox"
                    checked={selected.includes(key)}
                    disabled={cases.length >= size && !selected.includes(key)}
                    onChange={(e) => {
                      allow(false);
                      pick(e.target.checked ? [...selected, key] : selected.filter((s) => s !== key));
                    }}
                  />{' '}
                  {tags} · v{r.revision}
                </label>
                <p>{r.sample.prompt}</p>
                <p>
                  {t('expected')} · {r.sample.expected}
                </p>
                <Button size="sm" variant="outline" onClick={() => set(r)}>
                  {t('edit')}
                </Button>
                {data.records
                  .filter((old) => old.id === r.id && old.revision < r.revision)
                  .map((old) => (
                    <details key={old.revision}>
                      <summary>v{old.revision}</summary>
                      {old.sample.prompt} · {old.sample.expected} · {old.sample.evidence}
                    </details>
                  ))}
              </article>
            );
          })}
          <label>
            {t('agent')}
            <select
              className={select}
              value={agent}
              onChange={(e) => {
                choose(e.target.value);
                allow(false);
              }}
            >
              {options(agents)}
            </select>
          </label>
          <label>
            <input type="checkbox" checked={consent} onChange={(e) => allow(e.target.checked)} />{' '}
            {t('confirm')}
          </label>
          <Button
            disabled={
              !agent ||
              !consent ||
              !cases.length ||
              cases.length > size ||
              cases.length !== selected.length ||
              tool.busy
            }
            onClick={() => {
              allow(false);
              tool.send({
                action: 'runCases',
                agent,
                id: crypto.randomUUID(),
                cases,
                requestCap,
                parallelism,
                confirm: true,
              });
            }}
          >
            {t('run')} · {cases.length}/{size}
          </Button>
          {tool.status}
          <h3 className="font-semibold">{t('history')}</h3>
          {!!latest.length && (
            <>
              <label>
                {t('reference')}
                <select className={select} value={reference} onChange={(e) => compare(e.target.value)}>
                  <option value="">{t('previous')}</option>
                  {suites.map((id) => (
                    <option key={id} value={id}>
                      {id.slice(0, 8)}
                    </option>
                  ))}
                </select>
              </label>
              <Button
                variant="outline"
                disabled={!reference}
                onClick={() => {
                  const entries = current.filter((r) =>
                    history.some(
                      (old) => old.suite === reference && old.id === r.id && old.revision === r.revision,
                    ),
                  );
                  allow(false);
                  resize(Math.max(size, entries.length));
                  pick(entries.map((r) => r.id + '-' + r.revision));
                }}
              >
                {t('repeat')}
              </Button>
              <p>
                {t('latest')} · {suites[0]?.slice(0, 8)} · {t('pass')} {latest.filter((r) => r.pass).length}/
                {latest.filter(r=>r.pass!==null).length}
                {' · '}{all('Signals.technical')} {latest.filter(r=>r.state==='failed').length}
                {' · '}{all('Signals.cancelled')} {latest.filter(r=>r.state==='cancelled').length}
                {' · '}{all('Signals.requests')} {latest.reduce((sum,r)=>sum+r.requests,0)}
              </p>
              <div className="flex flex-wrap gap-3">
                {(['regressed', 'improved', 'unknown'] as const).map((key) => (
                  <span key={key}>
                    {t(key)} {latest.filter((r) => r.change === key).length}
                  </span>
                ))}
              </div>
            </>
          )}
          {comparisons.map((row) => (
            <div key={row.task} className="border-t py-2">
              <a className="underline" href={'/workspace/tasks/' + row.task}>
                {row.sample.category} v{row.revision} · {t(row.change)}
              </a>
              <p>
                {row.suite.slice(0, 8)} · {t('agent')} v{row.profile} · {row.model ?? row.provider} ·{' '}
                {row.skills.join(', ')} · {row.ms ?? '—'} ms ·{' '}
                {row.input === null || row.output === null ? '—' : row.input + row.output}{' '}
                {all('Cases.tokens')}
              </p>
              {row.pass === false && (
                <p>
                  {t('advice')} {row.sample.expected}
                </p>
              )}
            </div>
          ))}
        </section>
      </div>
    </details>
  );
}
