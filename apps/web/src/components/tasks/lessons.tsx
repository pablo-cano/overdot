'use client';
import { lessonPanel, type LessonPanel, type LessonAction, type TaskSnapshot, type ApiError } from '@overdot/core';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { post } from '@/lib/http-client';
import { Button } from '../ui/button';
import { Label, Input, Textarea } from '../ui/fields';
import { Choice } from '../ui/choice';

export function Recall({items}:{items?:TaskSnapshot['attempts'][number]['recall']}) {
  const t=useTranslations();
  if(!items?.length)return null;
  const changed=items.some(i=>i.status==='changed');
  const unknown=items.some(i=>i.status==='unavailable');
  return <details data-evidence="" className="my-2 rounded-lg border p-3 text-sm [overflow-wrap:anywhere]">
    <summary className="cursor-pointer font-medium">{t('Learn.recall')}{changed?' · '+t('Evidence.changed'):''}{unknown?' · '+t('Evidence.missing'):''}</summary>
    <p className="mt-2 text-xs text-muted-foreground">{t('Evidence.scope')}</p>
    {items.map((item,index)=><div key={index} className="mt-3 space-y-1">
      {item.status==='unavailable'?<p>{t('Evidence.missing')}</p>:<>
        <strong dir="auto">{item.title} · {item.version}</strong>
        <p dir="auto" className="whitespace-pre-wrap">{item.excerpt}</p>
        {item.status==='changed'&&<>
          <p className="font-medium">{t('Evidence.history',{from:item.version!,to:item.latest!})}</p>
          <details><summary className="cursor-pointer underline">{t('Evidence.inspect')}</summary>
          <p className="whitespace-pre-wrap" dir="auto">{item.now}</p></details>
          <Link className="inline-block font-medium underline" href={'/workspace/projects/'+item.project+'#projectTasks'}>{t('Evidence.repeat')}</Link>
        </>}
      </>}
    </div>)}
  </details>;
}

function Review({
  source,
  lesson,
  options,
  act,
  busy,
}: {
  source: string;
  lesson: LessonPanel['lessons'][number];
  options: LessonPanel['options'];
  act: (form: LessonAction) => void;
  busy: boolean;
}) {
  const t = useTranslations('Learn');
  const { kind, revision } = lesson;
  const w = useTranslations('Workflows');
  const [objective, setObjective] = useState('');
  const [consent, allow] = useState(false);
  const [title, rename] = useState(lesson.title);
  const [body, edit] = useState(lesson.body);
  const [selected, select] = useState('new');
  const choices = options.filter((o) => o.kind === kind);
  const target = choices.find((o) => o.id === selected);
  const [sample, change] = useState('');
  return (
    <section className="grid gap-3 border-t pt-3">
      <h4 className="font-semibold">
        {t(kind)} · {t(lesson.state)}
      </h4>
      {kind === 'skill' && (
        <div className="flex flex-wrap gap-3 text-sm underline">
          <Link href={'/workspace/tasks/' + source}>{w('sourceTask')}</Link>
          {lesson.rehearsal && <Link href={'/workspace/tasks/' + lesson.rehearsal}>{w('openTest')}</Link>}
        </div>
      )}
      {lesson.state === 'approved' && kind === 'skill' && (
        <Link className="text-sm underline" href="/workspace/agents">
          {t('assign')}
        </Link>
      )}
      {lesson.state === 'pending' && (
        <>
          {lesson.evidence && (
            <blockquote className="border-l-2 px-3 text-sm [overflow-wrap:anywhere]" dir="auto">
              {lesson.evidence}
            </blockquote>
          )}
          <p className="text-sm text-muted-foreground">{t(kind === 'skill' ? 'redact' : 'context')}</p>
          <Label>
            {t('title')}
            <Input className="mt-1" value={title} onChange={(e) => rename(e.target.value)} maxLength={60} />
          </Label>
          <Label>
            {t('content')}
            <Textarea
              className="mt-1"
              dir="auto"
              value={body}
              rows={5}
              onChange={(e) => edit(e.target.value)}
              maxLength={2000}
            />
          </Label>
          {kind === 'skill' && (
            <details className="text-sm">
              <summary className="cursor-pointer">{t('simulate')}</summary>
              <Label>
                {t('example')}
                <Input value={sample} onChange={(e) => change(e.target.value)} maxLength={90} />
              </Label>
              <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-sidebar p-3 [overflow-wrap:anywhere]">
                {body.replaceAll('{{project}}', () => sample || '{{project}}')}
              </pre>
              <Label>
                {w('rehearse')}
                <Textarea
                  value={objective}
                  maxLength={1200}
                  onChange={(e) => {
                    allow(false);
                    setObjective(e.currentTarget.value);
                  }}
                />
              </Label>
              <label className="my-2 flex gap-2">
                <input type="checkbox" checked={consent} onChange={(e) => allow(e.target.checked)} />
                {w('testCost')}
              </label>
              <Button
                variant="outline"
                type="button"
                disabled={busy || !consent || !objective.trim() || !body.trim() || !title.trim()}
                onClick={() => {
                  allow(false);
                  act({
                    action: 'rehearse',
                    kind: 'skill',
                    request: crypto.randomUUID(),
                    revision,
                    title,
                    body,
                    prompt: objective,
                    consent: true,
                  });
                }}
              >
                {w('rehearse')}
              </Button>
            </details>
          )}
          {!!choices.length && (
            <Label>
              {t('saveAs')}
              <Choice
                id={'replace-' + kind}
                value={selected}
                onChange={select}
                items={[
                  { value: 'new', label: t('new') },
                  ...choices.map((o) => ({ value: o.id, label: o.title + ' · ' + o.version })),
                ]}
              />
            </Label>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={busy || !body.trim() || !title.trim()}
              onClick={() =>
                act({
                  action: 'approve',
                  kind,
                  title,
                  body,
                  revision,
                  replace: target ? { id: target.id, version: target.version } : undefined,
                })
              }
            >
              {t(target ? 'revise' : 'approve')}
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => act({ action: 'dismiss', kind, revision })}>
              {t('dismiss')}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}

export function Lessons({ id, project, auto }: { id: string; project: boolean; auto: boolean }) {
  const t = useTranslations();
  const [panel, set] = useState<LessonPanel>();
  const [error, fail] = useState<ApiError>();
  const [busy, wait] = useState(false);
  const [correction, edit] = useState('');
  const path = '/api/tasks/' + id + '/lessons';
  useEffect(() => {
    if (!auto) return;
    let current = true;
    void post(path, { action: 'list' }, lessonPanel).then((r) => {
      if (current) {
        if ('error' in r) fail(r.error);
        else set(r.data);
      }
    });
    return () => {
      current = false;
    };
  }, [path, auto]);
  async function act(form: LessonAction) {
    wait(true);
    fail(undefined);
    const r = await post(path, form, lessonPanel, form.action === 'dismiss' || form.action === 'approve');
    if ('error' in r) fail(r.error);
    else {
      set(r.data);
      edit('');
    }
    wait(false);
  }
  return (
    <div className="grid min-w-0 gap-3 rounded-2xl border bg-card p-5">
      <h3 className="font-semibold">{t('Learn.heading')}</h3>
      {!panel ? (
        <Button variant="outline" className="w-fit" disabled={busy} onClick={() => void act({ action: 'list' })}>
          {t('Learn.open')}
        </Button>
      ) : (
        <>
          {panel.lessons.map((l) => (
            <Review
              source={id}
              key={l.kind + l.revision}
              lesson={l}
              options={panel.options}
              act={act}
              busy={busy}
            />
          ))}
          {panel.lessons.length < (project ? 2 : 1) && (
            <>
              <Label>
                {t('Learn.correction')}
                <Textarea
                  className="mt-2"
                  value={correction}
                  onChange={(e) => edit(e.target.value)}
                  maxLength={1200}
                />
              </Label>
              <div className="flex flex-wrap gap-2">
                {(['memory', 'skill'] as const).map(
                  (kind) =>
                    (project || kind === 'skill') &&
                    !panel.lessons.some((l) => l.kind === kind) && (
                      <Button
                        key={kind}
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          void act({ action: 'suggest', kind, correction: correction.trim() || undefined })
                        }
                      >
                        {t(kind === 'skill' ? 'Learn.createSkill' : 'Learn.createMemory')}
                      </Button>
                    ),
                )}
              </div>
            </>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {t(`Errors.${error}`)}
        </p>
      )}
    </div>
  );
}
