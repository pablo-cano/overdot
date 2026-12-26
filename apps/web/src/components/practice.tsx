'use client';
import { type PracticeAction, type ApiError } from '@overdot/core';
import type { practiceView } from '@overdot/db/workspace';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { z } from 'zod';
import Link from 'next/link';
import { post } from '@/lib/http-client';
import { Choice } from './ui/choice';
import { Button } from './ui/button';
import { Input, Textarea } from './ui/fields';

type Data = Awaited<ReturnType<typeof practiceView>>;
export type Groups = { agents: { id: string; name: string }[]; projects: { id: string; name: string }[] };
const box = 'grid min-w-0 gap-4 rounded-2xl border bg-card p-4 text-sm sm:p-6';
function Improve({
  data,
  rule,
  busy,
  send,
}: {
  data: Data;
  rule: Data['rules'][number];
  busy: boolean;
  send: (v: PracticeAction) => void;
}) {
  const t = useTranslations();
  const [target, choose] = useState(rule.skill ?? data.skills[0]?.skillId);
  const selected = data.skills.find((s) => s.skillId === target);
  if (!selected) return null;
  return (
    <details>
      <summary className="cursor-pointer font-semibold">{t('Practice.improve')}</summary>
      <form
        key={target}
        className="mt-3 grid gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          send({
            action: 'improve',
            id: rule.id,
            stamp: rule.stamp,
            skill: selected.skillId,
            revision: selected.revision,
            instructions: String(new FormData(event.currentTarget).get('body')),
          });
        }}
      >
        <label className="sr-only" htmlFor={rule.id}>
          {t('Learn.skill')}
        </label>
        <Choice
          id={rule.id}
          value={target}
          onChange={choose}
          items={data.skills.map((s) => ({ value: s.skillId, label: s.name + ' · ' + s.revision }))}
        />
        <Textarea
          name="body"
          aria-label={t('Learn.content')}
          required
          rows={5}
          maxLength={2000}
          defaultValue={selected.instructions + '\n' + rule.title + ' = ' + rule.pending}
        />
        <p>{t('Practice.revision')}</p>
        <Button disabled={busy}>{t('Learn.revise')}</Button>
      </form>
    </details>
  );
}
export function Practice({ data, agents, projects, personal }: Groups & { data: Data; personal: boolean }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState<ApiError>();
  const t = useTranslations();
  const send = (form: PracticeAction, reset?: HTMLFormElement) =>
    start(async () => {
      setError(undefined);
      const res = await post('/api/practice', form, z.object({ ok: z.literal(true) }));
      if ('error' in res) setError(res.error);
      else reset?.reset();
      router.refresh();
    });
  const scopes = [
    ...(personal ? [{ id: 'user', name: t('Practice.user') }] : []),
    ...agents.map((a) => ({ id: 'a' + a.id, name: t('Practice.agent') + ' · ' + a.name })),
    ...projects.map((p) => ({ id: 'p' + p.id, name: t('Practice.project') + ' · ' + p.name })),
  ];
  return (
    <>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {t(`Errors.${error}`)}
        </p>
      )}
      <section className={box}>
        <h2 className="text-lg font-semibold">{t('Practice.memory')}</h2>
        <p className="text-muted-foreground">{t('Practice.context')}</p>
        {personal && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-muted p-3">
            <Button
              size="sm"
              disabled={busy}
              aria-pressed={data.enabled}
              variant={data.enabled ? 'outline' : 'default'}
              onClick={() => send({ action: 'settings', enabled: !data.enabled })}
            >
              {t(data.enabled ? 'Practice.disable' : 'Practice.enable')}
            </Button>
            <p className="min-w-52 flex-1 text-xs leading-5">{t('Practice.hint')}</p>
          </div>
        )}
        <form
          className="grid gap-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            const node = e.currentTarget,
              d = new FormData(node),
              scope = String(d.get('scope'));
            send(
              {
                action: 'propose',
                title: String(d.get('title')),
                value: String(d.get('value')),
                agent: scope.startsWith('a') ? scope.slice(1) : undefined,
                project: scope.startsWith('p') ? scope.slice(1) : undefined,
              },
              node,
            );
          }}
        >
          <div>
            <label className="sr-only" htmlFor="memory-scope">
              {t('Practice.scope')}
            </label>
            <Choice
              id="memory-scope"
              name="scope"
              defaultValue={scopes[0]?.id}
              items={scopes.map((s) => ({ value: s.id, label: s.name }))}
            />
          </div>
          <Input
            required
            name="title"
            maxLength={60}
            aria-label={t('Practice.topic')}
            placeholder={t('Practice.topic')}
          />
          <Input
            required
            name="value"
            maxLength={600}
            aria-label={t('Practice.rule')}
            placeholder={t('Practice.rule')}
          />
          <Button disabled={busy}>{t('Practice.add')}</Button>
        </form>
        {data.rules.map((rule) => {
          const scope = rule.project ? 'p' + rule.project : rule.agent ? 'a' + rule.agent : 'user';
          const act = (decision: 'accept' | 'dismiss' | 'forget') =>
            send({ action: 'resolve', decision, id: rule.id, stamp: rule.stamp });
          return (
            <article key={rule.id + rule.stamp} className="grid min-w-0 gap-2 border-t pt-4 [overflow-wrap:anywhere]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong>{rule.title}</strong>
                <span className="text-xs text-muted-foreground">
                  {scopes.find((s) => s.id === scope)?.name ?? scope}
                </span>
              </div>
              {rule.body && (
                <p>
                  {t('Learn.approved')} · {rule.body}
                </p>
              )}
              {!!rule.origins.length&&<div className="flex flex-wrap gap-2">{rule.origins.map(id=><a key={id} className="underline" href={'/workspace/tasks/'+id}>{t('Approvals.openTask')} · {id.slice(0,8)}</a>)}</div>}
              {!!rule.history.length&&<details>
                <summary>{t('Practice.revisions')} · v{rule.version}</summary>
                {rule.history.map(h=><div key={h.version} className="mt-2 grid gap-2">
                  <p>v{h.version} · {h.at.slice(0,10)} · {h.body}</p>
                  <Button size="sm" disabled={busy||!!rule.pending} variant="outline"
                    onClick={()=>send({action:'restoreRule',id:rule.id,stamp:rule.stamp,version:h.version})}>{t('Practice.restoreRule')}</Button>
                </div>)}
              </details>}
              {rule.pending ? (
                <>
                  <div className="rounded-lg bg-muted p-3">
                    <strong>
                      {t(rule.body || rule.alternative ? 'Practice.conflict' : 'Learn.pending')} · ×{rule.hits}
                    </strong>
                    <p>{rule.pending}</p>
                    {rule.alternative && (
                      <p className="mt-3 border-t pt-2">
                        {t('Learn.pending')} · ×{rule.otherHits} · {rule.alternative}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" disabled={busy} onClick={() => act('accept')}>
                      {t('Learn.approve')}
                    </Button>
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => act('dismiss')}>
                      {t('Learn.dismiss')}
                    </Button>
                  </div>
                  {rule.hits >= 2 && <Improve data={data} rule={rule} busy={busy} send={send} />}
                </>
              ) : (
                <Button
                  className="justify-self-start"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => act('forget')}
                >
                  {t('Practice.forget')}
                </Button>
              )}
            </article>
          );
        })}
      </section>
      <section className={box}>
        <h2 className="text-lg font-semibold">{t('Practice.results')}</h2>
        <p className="text-muted-foreground">{t('Practice.metrics')}</p>
        {data.skills.map((skill) => {
          const counts = data.results.filter((r) => r.skill === skill.skillId);
          if (!counts.length) return null;
          return (
            <div key={skill.skillId} className="grid gap-2">
              <strong>{skill.name}</strong>
              {counts.map((c) => (
                <div key={c.revision} className="flex items-center gap-3 tabular-nums">
                  <span>v{c.revision}</span>
                  <progress
                    className="h-2 w-full"
                    aria-label={skill.name + ' ' + c.revision}
                    value={c.passed}
                    max={c.total}
                  />
                  <span className="whitespace-nowrap">
                    {c.passed}/{c.total} · {Math.round((100 * c.passed) / c.total)}%
                  </span>
                </div>
              ))}
            </div>
          );
        })}
        {data.recent.map((r) => (
          <div className="flex flex-wrap items-center gap-2 border-t pt-3" key={r.task + r.skill}>
            <div className="min-w-40 flex-1 [overflow-wrap:anywhere]">
              <Link href={'/workspace/tasks/' + r.task} className="underline">
                {r.objective}
              </Link>
              <p className="text-xs">
                {data.skills.find((s) => s.skillId === r.skill)?.name} · v{r.revision}
              </p>
            </div>
            {[true, false].map((passed) => (
              <Button
                key={String(passed)}
                variant={r.passed === passed ? 'default' : 'outline'}
                size="sm"
                disabled={busy}
                aria-pressed={r.passed === passed}
                onClick={() => send({ action: 'rate', task: r.task, skill: r.skill, passed })}
              >
                {t(passed ? 'Practice.pass' : 'Practice.fail')}
              </Button>
            ))}
          </div>
        ))}
      </section>
    </>
  );
}
