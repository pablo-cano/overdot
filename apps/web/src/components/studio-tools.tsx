'use client';
import { useWorkspaceDraft } from './workspace-session';
import { ScheduleDraft } from './from-chat';
import { regression, trialLabel } from './trial-label';
import { permitsModel } from '@overdot/core';
import { type ApiError, importedMemories, widgets, type PracticeAction, type StudioTool } from '@overdot/core';
import type { practiceView, toolView } from '@overdot/db/workspace';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useEffect, useTransition } from 'react';
import { z } from 'zod';
import { post } from '@/lib/http-client';
import { Button } from './ui/button';
import { Input, Textarea } from './ui/fields';
import { Choice } from './ui/choice';
import type { Groups } from './practice';

type Data = Awaited<ReturnType<typeof toolView>>;
type Memory = Awaited<ReturnType<typeof practiceView>>;
const box = 'grid min-w-0 gap-4 rounded-2xl border bg-card p-4 text-sm sm:p-6';
const heading = 'cursor-pointer text-lg font-semibold';
export function useTool() {
  const t = useTranslations();
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState<ApiError>();
  const [done, saved] = useState(false);
  const [key, setKey] = useState<string>();
  const send = (form: StudioTool | PracticeAction, finish?: () => void) =>
    start(async () => {
      setError(undefined);
      saved(false);
      setKey(undefined);
      const res = await post(
        form.action === 'undo' ||
          form.action === 'summarize' ||
          form.action === 'eraseVault' ||
          form.action === 'import' ||
          form.action === 'dream'
          ? '/api/practice'
          : '/api/studio-tools',
        form,
        z.object({ key: z.string().optional() }),
      );
      if ('error' in res) {
        setError(res.error);
        return;
      }
      saved(true);
      setKey(res.data.key);
      finish?.();
      router.refresh();
    });
  return {
    send,
    busy,
    key,
    status: error ? (
      <p className="text-danger" role="alert">
        {t(`Errors.${error}`)}
      </p>
    ) : done ? (
      <p role="status">{t('Advance.saved')}</p>
    ) : null,
  };
}

function useUpdates(ms: number) {
  const router = useRouter();
  useEffect(() => {
    if (!ms) return;
    const timer = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, ms);
    return () => clearInterval(timer);
  }, [router, ms]);
}

export function MemoryTools({
  agents,
  data,
  projects,
  personal,
}: {
  agents: Groups['agents'];
  data: Memory;
  projects: Groups['projects'];
  personal: boolean;
}) {
  const t = useTranslations();
  const { send, busy, status } = useTool();
  const [rows, load] = useState<ReturnType<typeof importedMemories>>([]);
  const [read, setRead] = useState(false);
  const [selected, select] = useState<number[]>([]);
  const parse = (s: string) => {
    load(importedMemories(s));
    select([]);
    setRead(true);
  };
  const [id, reset] = useState(0);
  useUpdates(data.dreaming || data.coverage.indexed < data.coverage.total ? 30000 : 0);
  return (
    <section className={box}>
      <h2 className={heading}>{t('Advance.index')}</h2>
      <p>{t('Advance.coverage', { total: data.coverage.total, indexed: data.coverage.indexed })}</p>
      {personal && (
        <>
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-muted p-3">
            <Button
              size="sm"
              aria-pressed={data.dreaming}
              disabled={busy}
              onClick={() => send({ action: 'dream', enabled: !data.dreaming })}
            >
              {t(data.dreaming ? 'Advance.stop' : 'Advance.dream')}
            </Button>
            <p className="max-w-xl">{t('Advance.dreamHint')}</p>
          </div>
          <button
            className="text-left text-sm underline"
            disabled={busy}
            type="button"
            onClick={async () => {
              if (window.confirm(t('Workflows.clearSessions'))) {
                const r = await post('/api/tasks/forget', {}, z.object({ forgotten: z.literal(true) }));
                if ('error' in r) window.alert(t(`Errors.${r.error}`));
                else window.alert(t('Workflows.cleared'));
              }
            }}
          >
            {t('Workflows.clearSessions')}
          </button>
          {data.vault.length > 0 && (
            <details>
              <summary className="cursor-pointer font-semibold">
                {t('Advance.vault')} · {data.vault.length}
              </summary>
              {data.vault.map((site) => (
                <div key={site.id} className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="break-all">
                    {site.address} · {agents.find((a) => a.id === site.agent)?.name} ·{' '}
                    {projects.find((p) => p.id === site.project)?.name ?? t('Practice.noProject')}
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm(t('Advance.erase') + '?')) send({ action: 'eraseVault', id: site.id });
                    }}
                  >
                    {t('Advance.erase')}
                  </Button>
                </div>
              ))}
            </details>
          )}
          {data.digest.map((d, i) => (
            <details className="rounded-lg border p-3" key={i}>
              <summary className="cursor-pointer break-words">
                {projects.find((p) => p.id === d.project)?.name} · {d.title} · {d.copies} ·{' '}
                {t(d.variants > 1 ? 'Practice.conflict' : 'Advance.merged')}
              </summary>
              {d.examples.map((v, index) => (
                <p className="mt-2 break-words" key={index}>
                  {v}
                </p>
              ))}
            </details>
          ))}
        </>
      )}
      {data.similar.length > 0 && (
        <details>
          <summary className={heading}>{t('Workflows.similar')}</summary>
          {data.similar.map((pair, i) => (
            <div className="my-3 break-words rounded-xl border p-3" key={i}>
              <strong>
                {projects.find((p) => p.id === pair.project)?.name} · {Math.round(pair.score * 100)}%
              </strong>
              <p>
                {pair.leftDate.slice(0, 10)} · {pair.leftTitle} · {pair.leftBody}
              </p>
              <p>
                {pair.rightDate.slice(0, 10)} · {pair.rightTitle} · {pair.rightBody}
              </p>
              <form
                className="mt-2 grid gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  send({
                    action: 'summarize',
                    project: pair.project,
                    left: pair.leftId,
                    right: pair.rightId,
                    v1: pair.v1,
                    v2: pair.v2,
                    title: String(f.get('title')),
                    body: String(f.get('body')),
                  });
                }}
              >
                <label>
                  {t('Learn.title')}
                  <Input required name="title" defaultValue={pair.leftTitle.slice(0, 100)} maxLength={100} />
                </label>
                <label>
                  {t('Learn.content')}
                  <Textarea
                    required
                    name="body"
                    maxLength={2000}
                    defaultValue={pair.leftBody + '\n' + pair.rightBody}
                  />
                </label>
                <Button disabled={busy}>{t('Workflows.merge')}</Button>
              </form>
            </div>
          ))}
        </details>
      )}
      {data.batches.length > 0 && (
        <details>
          <summary className={heading}>{t('Workflows.history')}</summary>
          {data.batches.map((item) => (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 break-all" key={item.batch}>
              <p>
                {projects.find((p) => p.id === item.project)?.name} · {item.source} ·{' '}
                {item.created.slice(0, 16)} · {item.count}
              </p>
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => {
                  if (window.confirm(t('Workflows.undo')))
                    send({ action: 'undo', project: item.project, batch: item.batch });
                }}
              >
                {t('Workflows.undo')}
              </Button>
            </div>
          ))}
        </details>
      )}
      <details key={id}>
        <summary className={heading}>{t('Advance.import')}</summary>
        <p className="my-3">{t('Advance.importHint')}</p>
        {projects.length ? (
          <form
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              send(
                {
                  action: 'import',
                  source: String(f.get('source')),
                  project: String(f.get('project')),
                  entries: selected.map((i) => rows[i]!),
                },
                () => {
                  reset(id + 1);
                  select([]);
                  load([]);
                  setRead(false);
                },
              );
            }}
          >
            <label htmlFor="import-project">{t('Practice.project')}</label>
            <Choice
              id="import-project"
              name="project"
              items={projects.map((p) => ({ value: p.id, label: p.name }))}
              defaultValue={projects[0]?.id}
            />
            <label>
              {t('Advance.source')}
              <Input name="source" maxLength={60} required />
            </label>
            <label>
              {t('Advance.file')}
              <Input
                type="file"
                accept=".json,.md,.txt"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  parse(f && f.size <= 2000000 ? await f.text() : '');
                }}
              />
            </label>
            <Textarea
              rows={3}
              maxLength={50000}
              aria-label={t('Learn.content')}
              placeholder={t('Advance.paste')}
              onChange={(e) => parse(e.target.value)}
            />
            {read && !rows.length && <p role="alert">{t('Errors.invalid')}</p>}
            <div className="grid max-h-80 gap-2 overflow-auto">
              {rows.map((entry, i) => (
                <label key={i} className="flex items-start gap-3 rounded-lg border p-3">
                  <input
                    type="checkbox"
                    checked={selected.includes(i)}
                    disabled={!selected.includes(i) && selected.length >= 10}
                    onChange={(e) =>
                      select(e.target.checked ? [...selected, i] : selected.filter((v) => v !== i))
                    }
                  />
                  <span className="min-w-0 break-words">
                    <strong>{entry.title}</strong>
                    <br />
                    {entry.body}
                  </span>
                </label>
              ))}
            </div>
            <Button disabled={busy || !selected.length}>
              {t('Advance.import')} ({selected.length})
            </Button>
          </form>
        ) : (
          <Link href="/workspace/projects" className="underline">
            {t('Workspace.projects')}
          </Link>
        )}
      </details>
      {status}
    </section>
  );
}

export function Trials({
  maintenance = [],
  trials,
  skills,
  agents,
}: {
  maintenance?: Data['maintenance'];
  trials: Data['trials'];
  skills: Memory['skills'];
  agents: Groups['agents'];
}) {
  const t = useTranslations();
  const { send, busy, status } = useTool();
  const [extra, add] = useState(0);
  const cases = Array.from({ length: extra }, (_, i) => i);
  const options = skills.filter((s) => s.revision >= 2);
  useUpdates(trials.some((s) => trialLabel(s) === 'Learn.running') ? 4000 : 0);
  return (
    <section className={box}>
      <details>
        <summary className={heading}>{t('Flow.maintenance')}</summary>
        {maintenance.map((s) => (
          <div
            key={s.id}
            className="my-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3"
          >
            <p>
              <strong>{s.name}</strong> · {t('Flow.uses')} {s.uses} · {t('Flow.failed')} {s.failures}
              {s.overlap && (
                <span className="block">
                  {t('Flow.overlap')} · {s.overlap}
                </span>
              )}
            </p>
            <Button
              size="sm"
              disabled={busy || s.assigned}
              variant="outline"
              onClick={() =>
                send({ action: 'archiveSkill', id: s.id, revision: s.revision, archive: !s.archived })
              }
            >
              {t(s.archived ? 'Flow.unarchive' : s.assigned ? 'Flow.assigned' : 'Flow.archive')}
            </Button>
          </div>
        ))}
      </details>
      <h2 className={heading}>{t('Advance.trial')}</h2>
      <p>
        {t('Workflows.rubric')} {t('Workspace.demoHint')}
        <span className="block">{t('Workflows.simulation')}</span>
      </p>
      {options.length && agents.length ? (
        <form
          className="grid gap-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget),
              skill = options.find((s) => s.skillId === f.get('skill'));
            const consent = e.currentTarget.elements.namedItem('consent');
            if (!(consent instanceof HTMLInputElement) || !consent.checked) return;
            consent.checked = false;
            if (skill)
              send({
                action: 'trial',
                skill: skill.skillId,
                id: crypto.randomUUID(),
                revision: skill.revision,
                agent: String(f.get('agent')),
                prompt: String(f.get('prompt')),
                expected: String(f.get('expected')),
                forbidden: String(f.get('forbidden') || ''),
                more: cases.map((i) => ({
                  prompt: String(f.get('prompt' + i)),
                  expected: String(f.get('expected' + i)),
                  forbidden: String(f.get('forbidden' + i) || ''),
                })),
                confirm: true,
              });
          }}
        >
          <div>
            <label htmlFor="trial-skill">{t('Learn.skill')}</label>
            <Choice
              id="trial-skill"
              name="skill"
              items={options.map((s) => ({
                value: s.skillId,
                label: s.name + ' · ' + (s.revision - 1) + ' / ' + s.revision,
              }))}
              defaultValue={options[0]?.skillId}
            />
          </div>
          <div>
            <label htmlFor="trial-agent">{t('Practice.agent')}</label>
            <Choice
              id="trial-agent"
              name="agent"
              items={agents.map((a) => ({ value: a.id, label: a.name }))}
              defaultValue={agents[0]?.id}
            />
          </div>
          <label>
            {t('Tasks.objective')}
            <Textarea required name="prompt" maxLength={1200} />
          </label>
          <label>
            {t('Advance.expected')}
            <Textarea required name="expected" maxLength={300} />
          </label>
          <label className="sm:col-span-2">
            {t('Workflows.forbidden')}
            <Input name="forbidden" maxLength={300} />
          </label>
          {cases.map((i) => (
            <fieldset key={i} className="grid gap-2 rounded-xl border p-3 sm:col-span-2">
              <legend>{i + 2}</legend>
              <label>
                {t('Tasks.objective')}
                <Textarea required name={'prompt' + i} maxLength={1200} />
              </label>
              <label>
                {t('Advance.expected')}
                <Textarea required name={'expected' + i} maxLength={300} />
              </label>
              <label>
                {t('Workflows.forbidden')}
                <Input name={'forbidden' + i} maxLength={300} />
              </label>
            </fieldset>
          ))}
          <div className="flex gap-2 sm:col-span-2">
            <Button
              variant="outline"
              type="button"
              disabled={extra >= 3 || busy}
              onClick={() => add(extra + 1)}
            >
              {t('Workflows.add')}
            </Button>
            {extra > 0 && (
              <Button variant="outline" type="button" onClick={() => add(extra - 1)}>
                −
              </Button>
            )}
          </div>
          <label className="flex items-center gap-2">
            <input key={extra} type="checkbox" name="consent" required />
            {t('Workflows.consent', { count: 2 + extra * 2 })}
          </label>
          <Button disabled={busy}>{t('Advance.run')}</Button>
        </form>
      ) : (
        <Link className="underline" href="/workspace/agents">
          {t('Advance.needVersions')}
        </Link>
      )}
      {status}
      {trials
        .filter((_, i) => i % 2 === 0)
        .map((a, i) => (
          <div className="grid min-w-0 gap-2 rounded-xl border p-3 [overflow-wrap:anywhere]" key={a.id}>
            <p className="break-words">
              <strong>
                {a.name} · {a.model ?? t('Agents.defaultName')}
              </strong>{' '}
              · {a.prompt}
              {a.simulation && <span className="block">{t('Workflows.simulated')} · v{a.simulation}</span>}
              {regression(a, trials[i * 2 + 1]) && (
                <strong className="block text-danger">{t('Flow.regression')}</strong>
              )}
            </p>
            {options.filter(s => s.skillId === a.skill).map(skill => {
              const original = a.revision + 1;
              const versions = original < skill.revision ? [original, skill.revision] : [skill.revision];
              return <div key={skill.skillId} className="flex flex-wrap gap-2">
                {versions.map(revision => {
                  const label = t(revision === skill.revision ? 'Flow.repeat' : 'Workflows.repeatPair');
                  return <Button key={revision} className="h-auto min-h-9 max-w-full py-2 whitespace-normal" disabled={busy} size="sm" variant="outline" onClick={() => {
                    if (window.confirm(label)) send({
                      action: 'trial', skill: a.skill, id: crypto.randomUUID(), revision, agent: a.agent,
                      prompt: a.prompt, expected: a.expected, forbidden: a.forbidden, confirm: true,
                    });
                  }}>{label} · {revision - 1} / {revision}</Button>;
                })}
              </div>;
            })}
            <p className="break-words text-muted-foreground">
              {t('Advance.expected')} · {a.expected}{' '}
              {a.forbidden && ' · ' + t('Workflows.forbidden') + ' · ' + a.forbidden}
            </p>
            {trials.slice(i * 2, i * 2 + 2).map((row) => (
              <Link
                className="flex min-w-0 flex-wrap justify-between gap-2 rounded-lg bg-muted p-2"
                href={'/workspace/tasks/' + row.task}
                key={row.task}
              >
                <span className="underline">
                  {row.revision} · {row.model ?? t('Agents.defaultName')} ·{' '}
                  {t(trialLabel(row))}
                </span>
                <span>
                  {row.pass !== null && (
                    <>
                      {row.similarity !== null && (
                        <>
                          {t('Workflows.similarity')} {Math.round(row.similarity * 100)}% ·{' '}
                        </>
                      )}
                      {row.met}/{row.total} · {t('Workflows.forbidden')} {row.forbiddenHits} ·{' '}
                    </>
                  )}
                  {row.observed && <span className="block break-words">{row.observed}</span>}
                  {row.seconds ?? '—'} s · {row.tokens ?? '—'} {t('Advance.tokens')}
                </span>
              </Link>
            ))}
          </div>
        ))}
    </section>
  );
}

export function Triggers({ items }: { items: Data['triggers'] }) {
  const t = useTranslations();
  const { send, busy, status, key } = useTool();
  const [choices, choose] = useState<Record<string, string>>({});
  return (
    <details className={box + ' mb-5'}>
      <summary className={heading}>{t('Advance.events')}</summary>
      <p className="my-3">{t('Advance.eventsHint')}</p>
      {items.map((item) => (
        <form
          key={item.id + item.event}
          className="mb-3 grid items-center gap-2 rounded-xl border p-3 sm:grid-cols-[1fr_1fr_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            const event = String(new FormData(e.currentTarget).get('event')) as Extract<
              StudioTool,
              { action: 'trigger' }
            >['event'];
            const form = new FormData(e.currentTarget);
            const fields = String(form.get('fields') || '')
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean);
            const conditions = String(form.get('rules') || '')
              .split('\n')
              .map((s) => s.trim())
              .filter(Boolean)
              .map((s) => {
                const or = s.startsWith('OR ');
                const [key, op, ...v] = (or ? s.slice(3) : s).split(/\s+/u);
                return {
                  ...(or ? { or: true as const } : {}),
                  key: key!,
                  op: op as 'gt' | 'lt' | 'eq' | 'contains',
                  value: v.join(' '),
                };
              });
            send({ action: 'trigger', fields, conditions, automation: item.id, version: item.version, event });
          }}
        >
          <label htmlFor={item.id + 'event'}>
            {item.name} · {item.received}
          </label>
          <Choice
            id={item.id + 'event'}
            name="event"
            items={(['off', 'completed', 'knowledge', 'webhook'] as const).map((v) => ({
              value: v,
              label: t(`Advance.${v}`),
            }))}
            defaultValue={item.event ?? 'off'}
            onChange={(v) => choose({ ...choices, [item.id]: v })}
          />
          <Button size="sm" disabled={busy}>
            {t(item.event ? 'Advance.replace' : 'Common.save')}
          </Button>
          {(choices[item.id] ?? item.event) === 'webhook' && (
            <div className="col-span-full grid gap-2">
              <label>
                {t('Workflows.fields')}
                <Input
                  id={'fields-' + item.id}
                  name="fields"
                  defaultValue={item.fields?.join(', ')}
                  placeholder="status, amount"
                />
              </label>
              <p>{t('Workflows.channels')}</p>
              <div className="flex flex-wrap gap-2">
                {[
                  ['Slack', 'event.channel, event.text'],
                  ['Teams', 'from.user.displayName, body.content'],
                ].map(([label, keys]) => (
                  <Button
                    type="button"
                    key={label}
                    size="sm"
                    variant="outline"
                    onClick={(e) => {
                      const fields = e.currentTarget.form?.elements.namedItem('fields');
                      if (fields instanceof HTMLInputElement) fields.value = keys!;
                    }}
                  >
                    {label}
                  </Button>
                ))}
              </div>

              <label>
                {t('Workflows.rules')} · eq / ne / contains / excludes / gt / lt / gte / lte / oneOf
                <span className="block text-xs">{t('Flow.conditions')}</span>
                <Textarea
                  name="rules"
                  defaultValue={item.conditions
                    ?.map((c) => (c.or ? 'OR ' : '') + [c.key, c.op, c.value].join(' '))
                    .join('\n')}
                  placeholder={'status eq paid\namount gt 50'}
                />
              </label>
            </div>
          )}
        </form>
      ))}
      {status}
      {key && (
        <div className="grid gap-2 rounded-lg bg-muted p-3">
          <p>{t('Advance.once')}</p>
          <code className="break-all">{'POST ' + window.location.origin + '/api/events'}</code>
          <code className="break-all">{'Authorization: Bearer ' + key}</code>
          <code>{'Idempotency-Key: UUID'}</code>
          <code>{'Content-Type: application/json'}</code>
        </div>
      )}
    </details>
  );
}

export function ReaderPages({
  pages,
}: {
  pages: Awaited<ReturnType<typeof import('@overdot/db/workspace').sharedPanels>>;
}) {
  const t = useTranslations();
  useUpdates(15000);
  return (
    <section className="mx-auto grid max-w-4xl gap-3 p-6">
      <h1 className="text-xl">{t('Workspace.pages')}</h1>
      {!pages.length && <p>{t('Workspace.unavailable')}</p>}
      {pages.map((p) => (
        <article key={p.id} className={box}>
          <h2 className={heading}>{p.title}</h2>
          <p className="whitespace-pre-wrap break-words">{p.body}</p>
          {p.reading && (
            <>
              <time>{p.tested}</time>
              <pre className="max-h-64 overflow-auto whitespace-pre-wrap">{p.reading}</pre>
            </>
          )}
        </article>
      ))}
    </section>
  );
}
export function Notices({
  items,
}: {
  items: Awaited<ReturnType<typeof import('@overdot/db/workspace').sourceNotices>>;
}) {
  const { send, busy, status } = useTool();
  const t = useTranslations();
  if (!items.length) return null;
  return (
    <section className={box}>
      {items.map((n) => (
        <div key={n.id}>
          <strong>
            {t('Flow.changed')} · {n.name}
          </strong>
          <p className="break-all">{n.excerpt}</p>
          <Button
            disabled={busy}
            variant="outline"
            onClick={() => send({ action: 'acknowledge', id: n.id, at: n.at.toISOString() })}
          >
            {t('Flow.read')}
          </Button>
        </div>
      ))}
      {status}
    </section>
  );
}
export function Pages({
  readers = [],
  pages,
  projects,
  feeds,
}: {
  readers?: { id: string; name: string }[];
  feeds: Data['feeds'];
  pages: Data['pages'];
  projects: Groups['projects'];
}) {
  const t = useTranslations();
  const { send, busy, status } = useTool();
  const router = useRouter();
  const [seed, consume] = useWorkspaceDraft('pageSeed', '');
  const [edit, show] = useState<Data['pages'][number] | 'new' | undefined>(seed ? 'new' : undefined);
  const p = edit === 'new' ? undefined : edit;
  useUpdates(pages.length && !edit ? 15000 : 0);
  return (
    <div className="mx-auto grid min-w-0 max-w-5xl gap-5 p-5 sm:p-9">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold">{t('Workspace.pages')}</h1>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => router.refresh()}>
            {t('Advance.refresh')}
          </Button>
          <Button onClick={() => show('new')}>{t('Advance.new')}</Button>
        </div>
      </header>
      <p className="text-sm text-muted-foreground">{t('Advance.pagesHint')}</p>
      {status}
      {edit && (
        <form
          key={p?.id ?? 'new'}
          className={box}
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            send(
              {
                action: 'page',
                automatic: f.has('autoRefresh'),
                audience: readers
                  .filter((r) => f.get('reader-' + r.id) !== 'off')
                  .map((r) => ({ account: r.id, data: f.get('reader-' + r.id) === 'data' })),
                title: String(f.get('title')),
                body: String(f.get('body')),
                widgets: widgets.filter((v) => f.has(v)),
                feed: feeds
                  .filter((item) => item.id === f.get('feed'))
                  .map(({ id, revision }) => ({ id, revision }))[0],
                project: f.get('project') === 'none' ? undefined : String(f.get('project')),
                previous: p ? { id: p.id, revision: p.revision } : undefined,
              },
              () => {
                consume(() => '');
                show(undefined);
              },
            );
          }}
        >
          <label>
            {t('Learn.title')}
            <Input
              name="title"
              defaultValue={p?.title ?? seed.split('\n')[0]?.slice(0, 80)}
              maxLength={80}
              required
            />
          </label>
          <label>
            {t('Learn.content')}
            <Textarea name="body" defaultValue={p?.body ?? seed} rows={5} maxLength={2500} />
          </label>
          {readers.map((r) => (
            <label key={r.id}>
              {r.name}
              <Choice
                id={'reader-' + r.id}
                name={'reader-' + r.id}
                defaultValue={p?.audience?.[r.id] ? 'data' : p?.audience?.[r.id] === false ? 'text' : 'off'}
                items={[
                  { value: 'off', label: t('Advance.off') },
                  { value: 'text', label: t('Flow.pageText') },
                  { value: 'data', label: t('Flow.pageData') },
                ]}
              />
            </label>
          ))}
          {!!feeds.length && (
            <label>
              <input name="autoRefresh" type="checkbox" defaultChecked={p?.automatic} /> {t('Flow.poll')}
            </label>
          )}
          {feeds.length > 0 && (
            <>
              <label htmlFor="page-feed">{t('Workflows.feed')}</label>
              <Choice
                id="page-feed"
                name="feed"
                items={[
                  { value: 'off', label: t('Advance.off') },
                  ...feeds.map((f) => ({ value: f.id, label: f.name + ' · v' + f.revision })),
                ]}
                defaultValue={
                  feeds.find((f) => f.id === p?.connector && f.revision === p?.sourceRevision)?.id ?? 'off'
                }
              />
            </>
          )}
          <label htmlFor="page-project">{t('Practice.project')}</label>
          <Choice
            id="page-project"
            name="project"
            items={[
              { value: 'none', label: t('Advance.allProjects') },
              ...projects.map((a) => ({ value: a.id, label: a.name })),
            ]}
            defaultValue={p?.project ?? 'none'}
          />
          <div className="flex flex-wrap gap-3">
            {widgets.map((w) => (
              <label key={w} className="flex items-center gap-2">
                <input type="checkbox" name={w} defaultChecked={p?.widgets.includes(w) ?? true} />
                {t(`Advance.${w}`)}
              </label>
            ))}
          </div>
          <div className="flex gap-2">
            <Button disabled={busy}>{t('Common.save')}</Button>
            <Button
              variant="outline"
              type="button"
              onClick={() => {
                consume(() => '');
                show(undefined);
              }}
            >
              {t('Common.cancel')}
            </Button>
          </div>
        </form>
      )}
      {pages.map((page) => (
        <article key={page.id} className={box}>
          <div className="flex flex-wrap justify-between gap-3">
            <h2 className="break-all text-xl font-semibold">{page.title}</h2>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  show(page);
                  window.scrollTo(0, 0);
                }}
              >
                {t('Advance.editPage')}
              </Button>
              <Button
                disabled={busy}
                size="sm"
                variant="ghost"
                onClick={() => {
                  if (window.confirm(t('Advance.remove')))
                    send({ action: 'remove', id: page.id, revision: page.revision }, () => show(undefined));
                }}
              >
                {t('Advance.deletePage')}
              </Button>
            </div>
          </div>
          <p className="text-muted-foreground">
            {projects.find((a) => a.id === page.project)?.name ?? t('Advance.allProjects')}
          </p>
          {page.connector && (
            <div className="grid gap-2 rounded-xl bg-muted p-3">
              <strong>
                {page.sourceName ?? t('Workspace.unavailable')} · {page.tested?.slice(0, 19) ?? '—'}
              </strong>
              {page.reading && (
                <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all">{page.reading}</pre>
              )}
              {page.sourceName && (
                <Button
                  disabled={busy || !['ready', 'failed'].includes(page.sourceState ?? '')}
                  variant="outline"
                  onClick={() =>
                    send({
                      action: 'refreshPage',
                      id: page.id,
                      revision: page.revision,
                      connector: page.connector!,
                      sourceRevision: page.sourceRevision!,
                    })
                  }
                >
                  {t('Workflows.refreshSource')}
                </Button>
              )}
            </div>
          )}
          {page.body && <p className="whitespace-pre-wrap break-words leading-6">{page.body}</p>}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {page.widgets.map((w) => {
              const stats = {
                tasks: [page.done, page.total],
                memory: [page.memory],
                outcomes: [page.passed, page.rated],
                connections: [page.ready, page.connections],
              }[w];
              return (
                <div key={w} className="flex flex-col gap-2 rounded-xl bg-muted p-4">
                  <span className="text-xs font-medium text-muted-foreground">{t(`Advance.${w}`)}</span>
                  <strong className="text-2xl tabular-nums">{stats.join(' / ')}</strong>
                  {stats[1] !== undefined && stats[1] > 0 && (
                    <progress
                      className="h-1 w-full"
                      aria-label={t(`Advance.${w}`)}
                      max={stats[1]}
                      value={stats[0]}
                    />
                  )}
                  {w === 'tasks' && (
                    <span>
                      {t('Hub.failed')} · {page.failed}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </article>
      ))}
    </div>
  );
}

export function WorkflowControls({
  settings,
  agents,
  personal,
  models,
}: {
  settings: Awaited<ReturnType<typeof import('@overdot/db/workspace').workflowSettings>>;
  agents: import('./new-conversation').AgentOption[];
  personal: boolean;
  models: readonly import('@overdot/core').CatalogModel[];
}) {
  const t = useTranslations();
  const { send, status, busy } = useTool();
  return (
    <section className={box}>
      {personal && (
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            disabled={busy}
            checked={settings.proactive}
            onChange={(e) => send({ action: 'proactive', enabled: e.target.checked })}
          />
          {t('Workflows.proactive')}
        </label>
      )}
      {personal && settings.proactive && settings.watches.length > 0 && (
        <details>
          <summary className={heading}>{t('Flow.poll')}</summary>
          {settings.watches.map((w) => (
            <form
              key={w.id + String(w.observe)}
              className="my-3 flex flex-wrap items-end gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                send({
                  action: 'observe',
                  id: w.id,
                  revision: w.revision,
                  observe: f.has('enable'),
                  match: String(f.get('match')).trim() || undefined,
                });
              }}
            >
              <label>
                <input name="enable" type="checkbox" defaultChecked={w.observe} /> {w.name}
              </label>
              <label>
                {t('Flow.match')}
                <Input name="match" maxLength={100} defaultValue={w.match ?? ''} />
              </label>
              <Button disabled={busy}>{t('Common.save')}</Button>
            </form>
          ))}
        </details>
      )}
      <details>
        <summary className={heading}>{t('Workflows.fallback')}</summary>
        <p className="my-3">{t('Flow.backup')}</p>
        {!agents.some((a) => a.model) && (
          <Link className="underline" href="/workspace/agents">
            {t('Workspace.agents')}
          </Link>
        )}
        {agents
          .filter((a) => a.model)
          .map((a) => (
            <form
              key={a.id}
              className="my-2 flex flex-wrap items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const choice = String(new FormData(e.currentTarget).get('secondary') || 'off');
                const match = models.find((m) => (m.provider ?? 'openai') + ':' + m.id === choice);
                send({
                  action: 'fallback',
                  agent: a.id,
                  primary: a.model!,
                  secondaryProvider: match?.provider ?? (match ? 'openai' : undefined),
                  secondary: match?.id ?? (choice === 'off' ? null : choice),
                });
              }}
            >
              <label>
                {a.name} · {a.model} →{' '}
                <Choice
                  name="secondary"
                  id={'backup-' + a.id}
                  defaultValue={
                    settings.fallback.find((f) => f.agent === a.id && f.primary === a.model)?.secondary ?? 'off'
                  }
                  items={[
                    { value: 'off', label: t('Advance.off') },
                    ...models
                      .filter(
                        (m) =>
                          m.id !== a.model &&
                          ((m.provider ?? 'openai') === a.provider
                            ? permitsModel({ ...a, model: m.id }, models)
                            : personal &&
                              permitsModel({ provider: m.provider ?? 'openai', model: m.id }, models)),
                      )
                      .map((m) => ({
                        value:
                          (m.provider ?? 'openai') === a.provider
                            ? m.id
                            : (m.provider ?? 'openai') + ':' + m.id,
                        label: (m.provider ?? 'openai') + ' · ' + m.id,
                      })),
                  ]}
                />
              </label>
              <Button disabled={busy} size="sm">
                {t('Common.save')}
              </Button>
            </form>
          ))}
        {settings.changes.map((item, i) => (
          <p key={i}>
            {item.previous} → {item.model}
          </p>
        ))}
      </details>
      {status}
    </section>
  );
}

export function Opportunities({
  items,
  zone,
}: {
  items: Awaited<ReturnType<typeof import('@overdot/db/workspace').opportunities>>;
  zone?: string;
}) {
  const t = useTranslations();
  const { send, status, busy } = useTool();
  if (!items.length) return null;
  return (
    <section className={box + ' mb-4'}>
      {items.map((item) => (
        <div key={item.id} className="flex flex-wrap items-center gap-2">
          <Link className="break-words underline" href={'/workspace/tasks/' + item.task}>
            {t(item.kind === 'failure' ? 'Workflows.failure' : 'Workflows.routine')} · {item.title}
          </Link>
          {item.kind === 'routine' && (
            <ScheduleDraft message={item.objective} agent={{ id: item.agent, name: item.title }} zone={zone} />
          )}
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => send({ action: 'dismiss', id: item.id })}
          >
            {t('Workflows.dismiss')}
          </Button>
        </div>
      ))}
      {status}
    </section>
  );
}
