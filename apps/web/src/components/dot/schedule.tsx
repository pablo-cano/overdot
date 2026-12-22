'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { automationSnapshotSchema, type AutomationSnapshot } from '@overdot/core/automation';
import { nextOccurrence } from '@overdot/core/recurrence';
import {
  limits,
  alternativeWeekdays,
  scheduleClock,
  mentionedWeekdays,
  unsupportedWeeklyPattern,
  weekCount,
  type ApiError,
} from '@overdot/core';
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
  const unsupported = unsupportedWeeklyPattern(text);
  const alternatives = alternativeWeekdays(text);
  const initialDays = initial?.rule.kind === 'weekdays' ? [1, 2, 3, 4, 5] : mentionedWeekdays(text);
  const [values, set] = useWorkspaceDraft(
    'schedule:' + scopeKey + ':' + JSON.stringify([agent.id, project, text, previous]),
    {
      day: proposedDay(text) ?? 0,
      days: initialDays.length > 1 && !alternatives ? initialDays : [],
      reviewTime: Date.now(),
      time: initial?.rule.time ?? (alternatives ? scheduleClock(text) : null) ?? '',
      runs: String(weekCount(text) ?? ''),
      objective: previous ?? text,
      request: undefined as { key: string; id: string } | undefined,
      saved: undefined as AutomationSnapshot | undefined,
    },
  );
  const [error, fail] = useState<ApiError>(),
    [removing, remove] = useState(false);
  const { day, days, time, runs, objective, saved, reviewTime: now } = values;
  const multi = initialDays.length > 1;
  const frequency = multi ? days.length : day ? 1 : 0;
  const maxRuns = Number(runs) * frequency;
  const rule = multi ? { kind: 'multi' as const, days, time } : { kind: 'weekly' as const, day, time };
  const valid =
    !unsupported &&
    !!frequency &&
    !!time &&
    !!objective.trim() &&
    Number.isInteger(Number(runs)) &&
    maxRuns > 0 &&
    maxRuns <= 100;
  const format = (date: number) =>
    new Intl.DateTimeFormat(locale, {
      timeZone: zone,
      weekday: 'long',
      month: 'short',
      year: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(date);
  const upcoming: number[] = [];
  if (valid) {
    let after = now;
    for (let i = 0; i < maxRuns; i++) {
      const next = nextOccurrence(rule, zone, now, after);
      if (next === null) break;
      upcoming.push(next);
      after = next;
    }
  }
  async function submit() {
    if (pending || !valid || !manage || saved || !upcoming.length) return;
    const expectedFirst = new Date(upcoming[0]!).toISOString();
    const fields = {
      name: objective.trim().slice(0, 80),
      objective,
      agentId: agent.id,
      project: project ? { projectId: project, includeKnowledge: false } : null,
      rule,
      timeZone: zone,
      missed: { kind: 'skip', until: new Date(upcoming.at(-1)!).toISOString() },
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
      { requestId: request.id, values: fields, expectedFirst },
      automationSnapshotSchema,
    );
    wait(false);
    if ('error' in result) {
      if (result.error === 'revisionConflict')
        set((v) => ({ ...v, request: undefined, reviewTime: Date.now() }));
      fail(result.error);
    } else {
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
      ) : unsupported ? (
        <p role="status">{t('Dot.unsupportedWeeks')}</p>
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
            {multi ? (
              <fieldset className="grid grid-cols-2 gap-2">
                <legend>{t(alternatives ? 'Dot.chooseDays' : 'Dot.week')}</legend>
                {Array.from({ length: 7 }, (_, i) => i + 1).map((n) => (
                  <label key={n} className="flex items-center gap-2 min-h-11">
                    <input
                      type="checkbox"
                      checked={days.includes(n)}
                      onChange={() =>
                        set((v) => ({
                          ...v,
                          days: v.days.includes(n) ? v.days.filter((x) => x !== n) : [...v.days, n].sort(),
                        }))
                      }
                    />
                    {new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(
                      Date.UTC(2026, 0, n + 4),
                    )}
                  </label>
                ))}
              </fieldset>
            ) : (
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
            )}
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
            {t('Dot.weeks')}
            <Input
              min={1}
              max={Math.floor(100 / (frequency || 1))}
              type="number"
              value={runs}
              onChange={(e) => set((v) => ({ ...v, runs: e.target.value }))}
            />
          </label>
          <p className="text-sm">
            {t('Automations.timeZone')} · {zone}
          </p>
          <p className="text-sm">{t('Dot.fixedEnd')}</p>
          {upcoming.length > 0 && (
            <p role="status">
              {t('Automations.runs')} · {upcoming.length}
            </p>
          )}
          <ul className="text-sm text-muted-foreground max-h-40 overflow-auto">
            {upcoming.map((date) => (
              <li key={date}>{format(date)}</li>
            ))}
          </ul>
          {upcoming.length > 4 && (
            <strong>
              {t('Dot.until')} · {format(upcoming.at(-1)!)}
            </strong>
          )}
          {desktop && <p>{t('Dot.local')}</p>}
          <Button type="button" disabled={pending || !valid || !upcoming.length} onClick={submit}>
            {t('Dot.schedule')}
          </Button>
        </>
      )}
      {error && (
        <p role="alert">
          {error === 'revisionConflict' && !saved ? t('Dot.changedDates') : t(`Errors.${error}`)}
        </p>
      )}
      <Button type="button" disabled={pending} variant="ghost" onClick={close}>
        {t(saved ? 'Common.close' : 'Common.cancel')}
      </Button>
    </div>
  );
}
