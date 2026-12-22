'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { automationSnapshotSchema, type AutomationSnapshot } from '@overdot/core/automation';
import { nextOccurrence } from '@overdot/core/recurrence';
import { limits, weekCount, type ApiError } from '@overdot/core';
import { z } from 'zod';
import { post, mutate } from '@/lib/http-client';
import { Button } from '../ui/button';
import { Input } from '../ui/fields';
import type { AgentOption } from '../new-conversation';
import { useWorkspaceDraft } from '../workspace-session';
import { useDotView } from './view';
import { scheduleFrom, proposedDay } from './schedule-rule';

export function Schedule({
  agent,
  text,
  zone,
  close,
  project,
  scopeKey,
  previous,
  pending,
  wait,
}: {
  pending: boolean;
  wait: (value: boolean) => void;
  agent: AgentOption;
  text: string;
  zone: string;
  close: () => void;
  project?: string;
  scopeKey: string;
  previous?: string;
}) {
  const t = useTranslations(),
    locale = useLocale(),
    router = useRouter();
  const { workspace, desktop, manage } = useDotView();
  const initial = scheduleFrom(text, zone);
  const [values, set] = useWorkspaceDraft(
    'schedule:' + scopeKey + ':' + JSON.stringify([agent.id, project, text, previous]),
    {
      day: initial?.rule.day ?? proposedDay(text) ?? 0,
      time: initial?.rule.time ?? '',
      runs: String(weekCount(text) ?? ''),
      objective: previous ?? text,
      request: undefined as { key: string; id: string } | undefined,
      saved: undefined as AutomationSnapshot | undefined,
    },
  );
  const [error, fail] = useState<ApiError>(),
    [removing, remove] = useState(false);
  const [now] = useState(() => Date.now());
  const { day, time, runs, objective, saved } = values;
  const maxRuns = Number(runs);
  const rule = { kind: 'weekly' as const, day, time };
  const valid =
    !!day && !!time && !!objective.trim() && Number.isInteger(maxRuns) && maxRuns > 0 && maxRuns <= 100;
  const format = (date: number) =>
    new Intl.DateTimeFormat(locale, {
      timeZone: zone,
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(date);
  const upcoming: string[] = [];
  if (valid) {
    let after = now;
    for (let i = 0; i < Math.min(4, maxRuns); i++) {
      const next = nextOccurrence(rule, zone, now, after);
      if (next === null) break;
      upcoming.push(format(next));
      after = next;
    }
  }
  async function submit() {
    if (pending || !valid || !manage || saved) return;
    const fields = {
      name: objective.trim().slice(0, 80),
      objective,
      agentId: agent.id,
      project: project ? { projectId: project, includeKnowledge: false } : null,
      rule,
      timeZone: zone,
      missed: { kind: 'skip' },
      maxRuns,
      toolLimit: 1,
      maxChildren: 0,
      enabled: true,
    };
    const key = JSON.stringify(fields);
    const request = values.request?.key === key ? values.request : { key, id: crypto.randomUUID() };
    set((v) => ({ ...v, request }));
    wait(true);
    fail(undefined);
    const result = await post(
      '/api/automations',
      { requestId: request.id, values: fields },
      automationSnapshotSchema,
    );
    wait(false);
    if ('error' in result) fail(result.error);
    else {
      set((v) => ({ ...v, saved: result.data }));
      router.refresh();
    }
  }
  async function cancel(item: AutomationSnapshot) {
    wait(true);
    fail(undefined);
    const response = await mutate(
      'PATCH',
      '/api/automations/' + item.id,
      { action: 'remove', version: item.version },
      z.object({ automation: automationSnapshotSchema }),
    );
    wait(false);
    if ('error' in response) fail(response.error);
    else {
      set((v) => ({ ...v, saved: response.data.automation }));
      router.refresh();
    }
  }
  return (
    <div className="grid gap-3 text-left">
      <strong>
        {agent.name ?? 'Dot'} · {workspace}
      </strong>
      {!manage ? (
        <p>{t('Automations.readOnly')}</p>
      ) : saved ? (
        <div className="grid gap-2">
          <p role="status">{t(saved.cancelledAt ? 'Dot.stopped' : 'Dot.created')}</p>
          <p className="break-words">{saved.objective}</p>
          {saved.cancelledAt && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                remove(false);
                set((v) => ({ ...v, saved: undefined, request: undefined }));
              }}
            >
              {t('Automations.create')}
            </Button>
          )}
          {!saved.cancelledAt && (
            <>
              {saved.nextAt && (
                <p>
                  {t('Automations.next')} · {format(Date.parse(saved.nextAt))} · {zone}
                </p>
              )}
              {removing && <p>{t('Automations.removeHint')}</p>}
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => (removing ? cancel(saved) : remove(true))}
              >
                {t(removing ? 'Automations.confirmRemove' : 'Automations.remove')}
              </Button>
            </>
          )}
        </div>
      ) : (
        <>
          <textarea
            aria-label={t('Tasks.objective')}
            className="rounded-lg border bg-background p-3"
            maxLength={limits.prompt}
            rows={3}
            value={objective}
            onChange={(e) => set((v) => ({ ...v, objective: e.target.value }))}
          />
          <div className="flex flex-wrap gap-3">
            <label className="grid grow gap-1">
              {t('Dot.week')}
              <select
                className="min-h-11 rounded-lg border bg-background px-2"
                value={day}
                onChange={(e) => set((v) => ({ ...v, day: Number(e.target.value) }))}
              >
                <option value="0">—</option>
                {Array.from({ length: 7 }, (_, i) => (
                  <option value={i + 1} key={i}>
                    {new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(
                      Date.UTC(2026, 0, i + 5),
                    )}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid grow gap-1">
              {t('Automations.time')}
              <Input
                type="time"
                value={time}
                onChange={(e) => set((v) => ({ ...v, time: e.target.value }))}
              />
            </label>
          </div>
          <label>
            {t('Automations.runs')}
            <Input
              min={1}
              max={100}
              type="number"
              value={runs}
              onChange={(e) => set((v) => ({ ...v, runs: e.target.value }))}
            />
          </label>
          <p className="text-sm">
            {t('Automations.timeZone')} · {zone}
          </p>
          <ul className="text-sm text-muted-foreground">
            {upcoming.map((date) => (
              <li key={date}>{date}</li>
            ))}
          </ul>
          {desktop && <p>{t('Dot.local')}</p>}
          <Button type="button" disabled={pending || !valid || !upcoming.length} onClick={submit}>
            {t('Dot.schedule')}
          </Button>
        </>
      )}
      {error && <p role="alert">{t(`Errors.${error}`)}</p>}
      <Button type="button" disabled={pending} variant="ghost" onClick={close}>
        {t(saved ? 'Common.close' : 'Common.cancel')}
      </Button>
    </div>
  );
}
