'use client';
import { useDismissAction } from './ui/action-dialog';

import { executionLimits, limits, researchLimits, type ApiError } from '@overdot/core';
import {
  automationRuleSchema,
  automationFieldsSchema,
  automationLimits,
  automationSnapshotSchema,
  validResearchAutomation,
  type AutomationFields,
  type AutomationRule,
  type AutomationSnapshot,
} from '@overdot/core/automation';
import { useRouter } from 'next/navigation';
import { nextOccurrence } from '@overdot/core/recurrence';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useRef, useState } from 'react';
import { z } from 'zod';
import { mutate, post } from '@/lib/http-client';
import { Button } from './ui/button';
import { Checkbox } from './ui/checkbox';
import { Choice, SearchChoice } from './ui/choice';
import { Input, Label, Textarea } from './ui/fields';
import { Switch } from './ui/switch';

const kinds = ['daily', 'weekdays', 'weekly', 'monthly', 'interval', 'once', 'multi', 'event'] as const;
function ruleFor(kind: AutomationRule['kind'], current: AutomationRule): AutomationRule {
  const time = 'time' in current ? current.time : '09:00';
  if (kind === 'multi') return { kind, days: [1, 3], time };
  if (kind === 'event') return { kind };
  if (kind === 'interval') return { kind, minutes: 60 };
  if (kind === 'once') return { kind, date: '', time };
  if (kind === 'weekly' || kind === 'monthly') return { kind, day: 1, time };
  return { kind, time };
}

export function AutomationForm({
  seed,
  initial,
  agentOptions,
  projects,
  zones,
  defaultZone,
  days,
  allowResearch,
}: {
  seed?: Pick<AutomationFields, 'name' | 'objective' | 'rule'>;
  initial?: AutomationSnapshot;
  agentOptions: { id: string; label: string; disabled: boolean; knowledge: boolean }[];
  projects: { id: string; name: string }[];
  zones: string[];
  defaultZone: string;
  days: string[];
  allowResearch: boolean;
}) {
  const dismiss = useDismissAction();
  const t = useTranslations();
  const router = useRouter();
  const [values, setValues] = useState<AutomationFields>(() =>
    initial
      ? automationFieldsSchema.strip().parse(initial)
      : {
          name: '',
          objective: '',
          agentId: agentOptions.find((agent) => !agent.disabled)?.id ?? '',
          project: null,
          rule: { kind: 'daily', time: '09:00' },
          timeZone: defaultZone,
          missed: { kind: 'skip' },
          maxRuns: 20,
          toolLimit: 6,
          maxChildren: 0,
          enabled: true,
          ...seed,
        },
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError>();
  const receipt = useRef<{ body: string; id: string }>(null);
  const change = <K extends keyof AutomationFields>(key: K, value: AutomationFields[K]) =>
    setValues((prior) => ({ ...prior, [key]: value }));
  const rule = values.rule;
  const [anchor] = useState(() => Date.now());
  const locale = useLocale();
  const until=values.missed.kind==='skip'?values.missed.until:undefined;
  const upcoming: string[] = [];
  if (automationRuleSchema.safeParse(rule).success && rule.kind !== 'event') {
    let cursor = anchor;
    for (let i = 0; i < Math.min(3, values.maxRuns - (initial?.emitted ?? 0)); i++) {
      const next =
        i === 0 &&
        initial?.nextAt &&
        initial.timeZone === values.timeZone &&
        JSON.stringify(initial.rule) === JSON.stringify(rule)
          ? Date.parse(initial.nextAt)
          : nextOccurrence(rule, values.timeZone, anchor, cursor);
      if (next === null || (until && next>Date.parse(until))) break;
      upcoming.push(
        new Intl.DateTimeFormat(locale, {
          timeZone: values.timeZone,
          weekday: 'short',
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        }).format(next),
      );
      cursor = next;
    }
  }
  const [research, setResearch] = useState(!!initial?.researchUrls);
  const [urls, setUrls] = useState(initial?.researchUrls?.join('\n') ?? '');
  const agent = agentOptions.find(({ id }) => id === values.agentId);
  const researchRunLimit = research ? automationLimits.researchRuns : automationLimits.runs;
  function toggleResearch(checked: boolean) {
    setResearch(checked);
    if (checked)
      setValues((prior) => ({
        ...prior,
        project: prior.project && { ...prior.project, includeKnowledge: false },
        maxChildren: 0,
        maxRuns: Math.min(prior.maxRuns, automationLimits.researchRuns),
        missed: { kind: 'skip' },
      }));
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const researchUrls = research
      ? urls
          .split(/\r?\n/u)
          .map((value) => value.trim())
          .filter(Boolean)
      : undefined;
    const parsed = automationFieldsSchema.safeParse({ ...values, researchUrls });
    if (!parsed.success || !validResearchAutomation(parsed.data)) {
      setError('invalid');
      return;
    }
    setError(undefined);
    setPending(true);
    const body = JSON.stringify(parsed.data);
    if (receipt.current?.body !== body) receipt.current = { body, id: crypto.randomUUID() };
    const result = initial
      ? await mutate(
          'PATCH',
          `/api/automations/${initial.id}`,
          { action: 'edit', version: initial.version, values: parsed.data },
          z.object({ automation: automationSnapshotSchema }),
        )
      : await post(
          '/api/automations',
          { requestId: receipt.current.id, values: parsed.data },
          automationSnapshotSchema,
        );
    setPending(false);
    if ('error' in result) setError(result.error);
    else {
      const saved = 'automation' in result.data ? result.data.automation : result.data;
      dismiss();
      router.push(`/workspace/automations?edit=${saved.id}`);
      router.refresh();
    }
  }
  return (
    <form
      noValidate
      onSubmit={submit}
      className="grid min-w-0 gap-4 rounded-xl border border-border bg-card p-5 sm:p-6"
    >
      <div className="grid gap-1.5">
        <Label htmlFor="automation-name">{t('Automations.name')}</Label>
        <Input
          id="automation-name"
          value={values.name}
          maxLength={80}
          onChange={(event) => change('name', event.target.value)}
          required
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="automation-agent">{t('Workspace.agent')}</Label>
        <SearchChoice
          id="automation-agent"
          value={values.agentId}
          onChange={(agentId) =>
            setValues((prior) => ({
              ...prior,
              agentId,
              project: prior.project && { ...prior.project, includeKnowledge: false },
            }))
          }
          items={agentOptions.map(({ id, label, disabled }) => ({ value: id, label, disabled }))}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="automation-project">{t('Automations.project')}</Label>
        <SearchChoice
          id="automation-project"
          value={values.project?.projectId ?? 'none'}
          onChange={(projectId) =>
            change(
              'project',
              !projectId || projectId === 'none' ? null : { projectId, includeKnowledge: false },
            )
          }
          items={[
            { value: 'none', label: t('Automations.noProject') },
            ...projects.map(({ id, name }) => ({ value: id, label: name })),
          ]}
        />
      </div>
      {!research && agent?.knowledge && values.project && (
        <Label className="flex items-center gap-2">
          <Checkbox
            checked={values.project.includeKnowledge}
            onCheckedChange={(checked) =>
              setValues((prior) => ({
                ...prior,
                project: prior.project && { ...prior.project, includeKnowledge: checked === true },
              }))
            }
          />
          {t('Knowledge.include')}
        </Label>
      )}
      <div className="grid gap-1.5">
        <Label htmlFor="automation-objective">{t('Tasks.objective')}</Label>
        <Textarea
          id="automation-objective"
          value={values.objective}
          maxLength={limits.prompt}
          onChange={(event) => change('objective', event.target.value)}
          required
        />
      </div>
      {(allowResearch || research) && (
        <div className="grid gap-2">
          <Label className="flex items-center gap-2" htmlFor="automation-research">
            <Checkbox
              id="automation-research"
              checked={research}
              onCheckedChange={(checked) => toggleResearch(checked === true)}
            />
            {t('Automations.research')}
          </Label>
          {research && (
            <>
              <Label htmlFor="automation-sources">{t('Research.urls')}</Label>
              <Textarea
                id="automation-sources"
                value={urls}
                onChange={(event) => setUrls(event.target.value)}
                maxLength={researchLimits.urls * (researchLimits.url + 1)}
                aria-describedby="automation-source-hint"
                required
              />
              <p id="automation-source-hint" className="text-xs leading-5 text-muted-foreground">
                {t('Automations.researchHint', { runs: automationLimits.researchRuns })}
              </p>
            </>
          )}
        </div>
      )}
      <fieldset className="grid gap-4 rounded-lg border border-border p-3">
        <legend className="px-1 text-sm font-semibold">{t('Automations.timing')}</legend>
        <div className="grid gap-1.5">
          <Label htmlFor="automation-rule">{t('Automations.frequency')}</Label>
          <Choice
            id="automation-rule"
            value={rule.kind}
            onChange={(value) => {
              const kind = kinds.find((candidate) => candidate === value);
              if (kind) change('rule', ruleFor(kind, rule));
            }}
            items={kinds.map((value) => ({ value, label: t(`Automations.kinds.${value}`) }))}
          />
        </div>
        {rule.kind === 'event' ? (
          <p className="text-sm">{t('Flow.eventOnly')}</p>
        ) : (
          <>
            {rule.kind === 'multi' && (
              <div className="flex flex-wrap gap-3">
                {days.map((label, i) => (
                  <Label key={label} className="flex items-center gap-1">
                    <Checkbox
                      checked={rule.days.includes(i + 1)}
                      onCheckedChange={(v) =>
                        change('rule', {
                          ...rule,
                          days: v ? [...rule.days, i + 1] : rule.days.filter((d) => d !== i + 1),
                        })
                      }
                    />
                    {label}
                  </Label>
                ))}
              </div>
            )}
            <div className="grid gap-1.5">
              <Label htmlFor="automation-zone">{t('Automations.timeZone')}</Label>
              <SearchChoice
                id="automation-zone"
                value={values.timeZone}
                onChange={(value) => change('timeZone', value)}
                items={zones.map((value) => ({ value, label: value }))}
              />
            </div>
            {'time' in rule && (
              <div className="grid gap-1.5">
                <Label htmlFor="automation-time">{t('Automations.time')}</Label>
                <Input
                  id="automation-time"
                  type="time"
                  value={rule.time}
                  onChange={(event) => change('rule', { ...rule, time: event.target.value })}
                  required
                />
              </div>
            )}
            {rule.kind === 'once' && (
              <div className="grid gap-1.5">
                <Label htmlFor="automation-date">{t('Automations.date')}</Label>
                <Input
                  id="automation-date"
                  type="date"
                  value={rule.date}
                  onChange={(event) => change('rule', { ...rule, date: event.target.value })}
                  required
                />
              </div>
            )}
            {rule.kind === 'weekly' && (
              <div className="grid gap-1.5">
                <Label htmlFor="automation-weekday">{t('Automations.weekday')}</Label>
                <Choice
                  id="automation-weekday"
                  value={String(rule.day)}
                  onChange={(day) => change('rule', { ...rule, day: Number(day) })}
                  items={days.map((label, index) => ({ value: String(index + 1), label }))}
                />
              </div>
            )}
            {rule.kind === 'monthly' && (
              <NumberField
                id="automation-monthday"
                label={t('Automations.monthday')}
                value={rule.day}
                min={1}
                max={31}
                onChange={(day) => change('rule', { ...rule, day })}
              />
            )}
            {rule.kind === 'interval' && (
              <NumberField
                id="automation-interval"
                label={t('Automations.interval')}
                value={rule.minutes}
                min={automationLimits.intervalMinutes}
                max={10080}
                onChange={(minutes) => change('rule', { ...rule, minutes })}
              />
            )}
            <p aria-live="polite" className="text-sm">
              {upcoming.length ? t('Flow.preview') + ' · ' + upcoming.join(' · ') : t('Flow.unclear')}
            </p>
            <p className="text-xs text-muted-foreground">{t('Automations.clockHint')}</p>
            {until && <p>{t('Dot.until')} · {new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'short',timeZone:values.timeZone}).format(new Date(until))} · {t('Dot.fixedEnd')}</p>}
            {!research && (
              <div className="grid gap-1.5">
                <Label htmlFor="automation-missed">{t('Automations.missed')}</Label>
                <Choice
                  id="automation-missed"
                  value={values.missed.kind}
                  onChange={(value) =>
                    change('missed', value === 'skip' ? { kind: 'skip' } : { kind: 'catch_up', limit: 1 })
                  }
                  items={[
                    { value: 'skip', label: t('Automations.skip') },
                    { value: 'catch_up', label: t('Automations.catchUp') },
                  ]}
                />
              </div>
            )}
            {values.missed.kind === 'catch_up' && (
              <NumberField
                id="automation-catch-up"
                label={t('Automations.catchUpLimit')}
                value={values.missed.limit}
                min={1}
                max={automationLimits.catchUp}
                onChange={(limit) => change('missed', { kind: 'catch_up', limit })}
              />
            )}
          </>
        )}
      </fieldset>
      <fieldset className="grid gap-4 rounded-lg border border-border p-3 sm:grid-cols-2">
        <legend className="px-1 text-sm font-semibold">{t('Automations.limits')}</legend>
        <NumberField
          id="automation-runs"
          label={t('Automations.runs')}
          value={values.maxRuns}
          min={1}
          max={researchRunLimit}
          onChange={(value) => change('maxRuns', value)}
        />
        <NumberField
          id="automation-tools"
          label={t('Collaboration.toolLimit')}
          value={values.toolLimit}
          min={1}
          max={executionLimits.toolCalls}
          onChange={(value) => change('toolLimit', value)}
        />
        {!research && (
          <NumberField
            id="automation-children"
            label={t('Collaboration.childrenLimit')}
            value={values.maxChildren}
            min={0}
            max={executionLimits.children}
            onChange={(value) => change('maxChildren', value)}
          />
        )}
      </fieldset>
      <div className="flex items-center gap-2">
        <Switch
          id="automation-enabled"
          checked={values.enabled}
          onCheckedChange={(checked) => change('enabled', checked)}
        />
        <Label htmlFor="automation-enabled">{t('Automations.enabled')}</Label>
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {t(`Errors.${error}`)}
        </p>
      )}
      {(!agent || agent.disabled) && (
        <p role="status" className="text-sm text-muted-foreground">
          {t('Workspace.unavailable')}
        </p>
      )}
      {research && !allowResearch && (
        <p role="status" className="text-sm text-muted-foreground">
          {t('Automations.researchOff')}
        </p>
      )}
      <Button
        type="submit"
        disabled={pending || !agent || agent.disabled || (research && !allowResearch)}
        className="w-fit"
      >
        {t('Automations.save')}
      </Button>
    </form>
  );
}

function NumberField({
  id,
  label,
  min,
  max,
  value,
  onChange,
}: {
  id: string;
  label: string;
  min: number;
  max: number;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="number"
        min={min}
        max={max}
        value={value || (min ? '' : 0)}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </div>
  );
}
