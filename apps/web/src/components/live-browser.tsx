'use client';
import { liveView, type LiveAction, type LiveFrame } from '@overdot/core';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { z } from 'zod';
import { post } from '@/lib/http-client';
import { Button } from './ui/button';
import { Input, Textarea } from './ui/fields';
import type { Groups } from './practice';

import { Choice } from './ui/choice';
type Session = z.infer<typeof liveView>['session'];
type Command = Extract<LiveAction, { action: 'send' }>['input'];

function Operation({
  frame,
  disabled,
  send,
}: {
  frame: LiveFrame;
  disabled: boolean;
  send: (input: Command) => void;
}) {
  const t = useTranslations();
  const [invalid, fail] = useState(false);
  const preview = frame.preview;
  return (
    <section className="grid gap-3 break-words rounded-xl border p-3">
      <p>{t('Workflows.postHelp')}</p>
      <form
        className="grid gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          try {
            const values = JSON.parse(String(f.get('values') || '{}'));
            fail(false);
            send({
              type: 'preview',
              index: Number(f.get('index')) - 1,
              verifyPath: String(f.get('verifyPath') || '') || undefined,
              expected: String(f.get('expected')),
              values,
            });
          } catch {
            fail(true);
          }
        }}
      >
        <label>
          {t('Workflows.number')}
          <Input required name="index" type="number" min={1} max={10} defaultValue={1} />
        </label>
        <label>
          JSON
          <Textarea name="values" placeholder='{"custname":"Demo"}' maxLength={4000} />
        </label>
        <label>
          {t('Workflows.marker')}
          <Input required name="expected" minLength={2} maxLength={100} />
        </label>
        <label>
          {t('Flow.verify')}
          <Input name="verifyPath" maxLength={200} placeholder={'/orders/{id}'} />
        </label>
        <Button disabled={disabled}>{t('Workflows.preview')}</Button>
        {invalid && <p role="alert">{t('Errors.invalid')}</p>}
      </form>
      {preview && (
        <div className="grid gap-2 rounded-xl bg-muted p-3">
          <strong>POST {preview.target}</strong>
          {preview.verifyPath && <code>GET {preview.verifyPath}</code>}
          {preview.entries.map(([k, v], i) => (
            <code className="whitespace-pre-wrap break-all" key={i}>
              {k} = {JSON.stringify(v)}
            </code>
          ))}
          <p>
            {t('Workflows.marker')} · {preview.expected}
          </p>
          <Button disabled={disabled} onClick={() => send({ type: 'approve', digest: preview.digest })}>
            {t('Workflows.approve')}
          </Button>
        </div>
      )}
      {frame.receipt && (
        <p role="status">
          {frame.receipt.check && (
            <span className="block break-all">
              GET {frame.receipt.check}{' '}
              {frame.receipt.state === 'uncertain' && (
                <Button disabled={disabled} onClick={() => send({ type: 'recheck' })}>
                  {t('Flow.recheck')}
                </Button>
              )}
            </span>
          )}
          {frame.receipt.target} · {frame.receipt.status || '—'} ·{' '}
          {t(frame.receipt.state === 'verified' ? 'Workflows.verified' : 'Workflows.uncertain')}
        </p>
      )}
    </section>
  );
}

function Demo({ steps }: { steps: LiveFrame['steps'] }) {
  const t = useTranslations();
  const [status, set] = useState<'ready' | 'saving' | 'saved' | 'failed'>('ready');
  const router = useRouter();
  const draft = steps
    .map(
      ({ action, label }, i) =>
        i +
        1 +
        '. ' +
        t(`Practice.step${action}`) +
        (action === 'scroll' || action === 'link' ? ' ' + label : ''),
    )
    .join('\n');
  return (
    <form
      className="grid gap-3 border-t pt-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        set('saving');
        const response = await post(
          '/api/skills',
          { name: form.get('name'), instructions: form.get('instructions') },
          z.object({ skillId: z.uuid() }),
        );
        if ('error' in response) set('failed');
        else {
          set('saved');
          router.refresh();
        }
      }}
    >
      <p>{t('Learn.redact')}</p>
      <Input required maxLength={60} name="name" aria-label={t('Learn.title')} placeholder={t('Learn.title')} />
      <Textarea
        required
        name="instructions"
        rows={6}
        maxLength={2000}
        aria-label={t('Learn.content')}
        defaultValue={draft}
      />
      <Button disabled={status === 'saving' || status === 'saved'}>{t('Practice.create')}</Button>
      {status === 'saved' && <p role="status">{t('Practice.revision')}</p>}
      {status === 'failed' && <p role="alert">{t('Errors.invalid')}</p>}
    </form>
  );
}

export function LiveBrowser({
  agents,
  projects,
  origins,
  logins,
}: Groups & { origins: string[]; logins: string[] }) {
  const t = useTranslations();
  const [session, show] = useState<Session>(null);
  const [url, setUrl] = useState(logins[0] ?? origins[0] + '/');
  const [busy, setBusy] = useState(false),
    [error, fail] = useState(false);
  const lock = useRef(false);
  const generation = useRef(0);
  const active = !!session;
  useEffect(() => {
    let closed = false;
    const poll = async () => {
      if (lock.current || document.hidden) return;
      const current = ++generation.current;
      const result = await post('/api/live', { action: 'poll' }, liveView);
      if (current !== generation.current) return;
      if (closed || lock.current) return;
      if ('error' in result) {
        fail(true);
        return;
      }
      if (active && !result.data.session) fail(true);
      show(result.data.session);
    };
    void poll();
    const timer = active ? setInterval(() => void poll(), 800) : undefined;
    return () => {
      closed = true;
      clearInterval(timer);
    };
  }, [active]);
  async function act(form: LiveAction) {
    if (lock.current) return;
    generation.current++;
    lock.current = true;
    setBusy(true);
    fail(false);
    const result = await post('/api/live', form, liveView);
    if ('error' in result) fail(true);
    else show(result.data.session);
    lock.current = false;
    setBusy(false);
  }
  const send = (input: Command) =>
    session && void act({ action: 'send', id: session.id, seq: session.seq, input });
  const frame = session?.frame,
    login = frame?.mode === 'login',
    recording = frame?.mode === 'record';
  const disabled = busy || !!session?.busy || !frame?.image;
  return (
    <section className="grid min-w-0 gap-4 rounded-2xl border bg-card p-4 text-sm sm:p-6">
      <h2 className="text-lg font-semibold">{t('Practice.live')}</h2>
      {error && (
        <p role="alert" className="text-danger">
          {t('Practice.failed')}
        </p>
      )}
      {!session ? (
        <form
          className="grid min-w-0 gap-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            void act({
              action: 'open',
              url,
              agent: String(form.get('agent')),
              project: form.get('project') === 'none' ? undefined : String(form.get('project')),
              restore: form.has('restore'),
              dynamic: form.has('dynamic'),
            });
          }}
        >
          <p className="text-muted-foreground sm:col-span-2">{t('Practice.liveHint')}</p>
          <div>
            <label htmlFor="browser-agent" className="sr-only">
              {t('Practice.agent')}
            </label>
            <Choice
              id="browser-agent"
              name="agent"
              defaultValue={agents[0]?.id}
              items={agents.map((a) => ({ value: a.id, label: a.name }))}
            />
          </div>
          <div>
            <label htmlFor="browser-project" className="sr-only">
              {t('Practice.project')}
            </label>
            <Choice
              id="browser-project"
              name="project"
              defaultValue="none"
              items={[
                { value: 'none', label: t('Practice.noProject') },
                ...projects.map((p) => ({ value: p.id, label: p.name })),
              ]}
            />
          </div>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            {[...logins, ...origins].map((s) => (
              <button
                type="button"
                className="break-all text-left text-xs underline"
                key={s}
                onClick={() => setUrl(s)}
              >
                {s}
              </button>
            ))}
          </div>
          <Input
            type="url"
            required
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            aria-label={t('Focus.address')}
          />
          <label className="flex items-center gap-2">
            <input type="checkbox" name="restore" />
            {t('Practice.restore')}
          </label>
          <label className="flex items-center gap-2 sm:col-span-2">
            <input type="checkbox" name="dynamic" />
            {t('Advance.dynamic')}
          </label>
          <Button disabled={busy || !agents.length} className="justify-self-start">
            {t('Practice.open')}
          </Button>
        </form>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong className="break-all" dir="ltr">
              {session.origin}
              {frame?.path}
            </strong>
            <Button
              disabled={busy}
              size="sm"
              variant="outline"
              onClick={() => void act({ action: 'close', id: session.id })}
            >
              {t('Practice.close')}
            </Button>
          </div>
          <p role="status">
            {!frame || session.busy
              ? t('Learn.running')
              : t(`Practice.${frame.mode}`) + ' · ' + t(`Practice.${frame.status}`)}
          </p>
          {frame?.image && (
            <>
              <button
                type="button"
                className="block w-full overflow-hidden rounded-xl border"
                disabled={disabled}
                onClick={(e) => {
                  if (e.detail === 0) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  send({
                    type: 'click',
                    x: Math.min(959, Math.max(0, Math.floor(((e.clientX - rect.left) * 960) / rect.width))),
                    y: Math.min(599, Math.max(0, Math.floor(((e.clientY - rect.top) * 600) / rect.height))),
                  });
                }}
              >
                <Image
                  unoptimized
                  width={960}
                  height={600}
                  className="w-full"
                  src={'data:image/jpeg;base64,' + frame.image}
                  alt={t('Practice.live')}
                />
              </button>
              <fieldset disabled={disabled} className="grid min-w-0 gap-3">
                <div className="flex flex-wrap gap-2">
                  {(['Tab', 'Enter', 'Backspace', 'PageUp', 'PageDown'] as const).map((key) => (
                    <Button
                      type="button"
                      key={key}
                      size="sm"
                      variant="outline"
                      onClick={() => send({ type: 'key', key })}
                    >
                      {key}
                    </Button>
                  ))}
                  {frame.mode === 'auto' && (
                    <Button size="sm" onClick={() => send({ type: 'pause' })}>
                      {t('Practice.pause')}
                    </Button>
                  )}
                  {!recording && !frame.dynamic && logins.some((s) => s.startsWith(session.origin + '/')) && (
                    <Button size="sm" onClick={() => send({ type: login ? 'manual' : 'login' })}>
                      {t(login ? 'Practice.manual' : 'Practice.login')}
                    </Button>
                  )}
                  {!recording && (
                    <Button size="sm" variant="outline" onClick={() => send({ type: 'save' })}>
                      {t('Practice.save')}
                    </Button>
                  )}
                  {!login && (
                    <Button size="sm" onClick={() => send({ type: recording ? 'stop' : 'record' })}>
                      {t(recording ? 'Practice.stop' : 'Practice.record')}{' '}
                      {recording ? frame.steps.length + '/25' : ''}
                    </Button>
                  )}
                </div>
                {login && frame.vault !== undefined && (
                  <details className="grid gap-2 rounded-xl border p-3">
                    <summary className="cursor-pointer font-semibold">{t('Advance.vault')}</summary>
                    <p className="my-2">{t('Advance.vaultHint')}</p>
                    {frame.vault && (
                      <div className="mb-3 flex flex-wrap gap-2">
                        <Button type="button" disabled={disabled} onClick={() => send({ type: 'useLogin' })}>
                          {t('Advance.use')}
                        </Button>
                        <Button type="button" variant="outline" onClick={() => send({ type: 'forgetLogin' })}>
                          {t('Advance.erase')}
                        </Button>
                      </div>
                    )}
                    <form
                      className="grid gap-2"
                      autoComplete="off"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const node = e.currentTarget,
                          values = new FormData(node);
                        send({
                          type: 'storeLogin',
                          username: String(values.get('username')),
                          password: String(values.get('password')),
                        });
                        node.reset();
                      }}
                    >
                      <label>
                        {t('Advance.username')}
                        <Input name="username" required maxLength={240} autoComplete="off" />
                      </label>
                      <label>
                        {t('Practice.password')}
                        <Input
                          name="password"
                          type="password"
                          required
                          maxLength={256}
                          autoComplete="new-password"
                        />
                      </label>
                      <Button>{t('Advance.store')}</Button>
                    </form>
                  </details>
                )}
                {login && <p>{t('Practice.loginHint')}</p>}
                {recording && <p>{t('Practice.recordHint')}</p>}
                {(login ? ['text', 'password'] : ['text']).map((kind) => (
                  <form
                    className="flex gap-2"
                    key={kind}
                    autoComplete="off"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const node = e.currentTarget;
                      send({
                        type: 'insert',
                        password: kind === 'password',
                        text: String(new FormData(node).get('entry')),
                      });
                      node.reset();
                    }}
                  >
                    <Input
                      type={kind}
                      maxLength={256}
                      autoComplete="off"
                      name="entry"
                      required
                      aria-label={t(kind === 'password' ? 'Practice.password' : 'Practice.input')}
                      placeholder={t(kind === 'password' ? 'Practice.password' : 'Practice.input')}
                    />
                    <Button variant="outline">{t('Practice.insert')}</Button>
                  </form>
                ))}
                {!login && !recording && (
                  <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      send({ type: 'auto', goal: String(new FormData(e.currentTarget).get('goal')) });
                    }}
                  >
                    <Input
                      required
                      minLength={2}
                      maxLength={150}
                      name="goal"
                      aria-label={t('Practice.goal')}
                      placeholder={t('Practice.goal')}
                    />
                    <Button>{t('Practice.auto')}</Button>
                  </form>
                )}
              </fieldset>
              {frame.operations && frame.mode === 'manual' && (
                <Operation frame={frame} disabled={disabled} send={send} />
              )}
              {!recording && !login && frame.steps.length > 0 && <Demo steps={frame.steps} />}
            </>
          )}
        </>
      )}
    </section>
  );
}
