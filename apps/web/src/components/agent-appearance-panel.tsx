'use client';

import { ArrowDown, ArrowUp, Dices, Pause, Play, RotateCcw, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { z } from 'zod';
import { agentAppearanceSchema, avatarAnimations, avatarColors, avatarExpressions, avatarShapes, defaultAgentAppearance, type AgentAppearance, type AvatarSettings, type AvatarStateId } from '@overdot/core/appearance';
import { type ApiError } from '@overdot/core';
import { mutate } from '@/lib/http-client';
import { AgentAvatar } from './agent-avatar';
import { Button } from './ui/button';
import { Choice } from './ui/choice';
import { Input, Label } from './ui/fields';

const response = z.object({ appearance: agentAppearanceSchema.nullable() });

export function AgentAppearancePanel({ agentId, initial, editable }: { agentId: string; initial: AgentAppearance | null; editable: boolean }) {
  const t = useTranslations('AgentAppearance');
  const errors = useTranslations('Errors');
  const router = useRouter();
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [playing, setPlaying] = useState(true);
  const [pending, setPending] = useState(false);
  const [outcome, setOutcome] = useState<ApiError | 'saved'>();
  const value = draft ?? defaultAgentAppearance(agentId);
  const { settings } = value;
  const dirty = JSON.stringify(saved) !== JSON.stringify(draft);
  const disabled = pending || !editable;
  const shapeLabel = (shape: AgentAppearance['shape']) => t(`shapes.${shape}`);
  const animations = avatarAnimations.map(({ value }) => ({ value, label: t(`animations.${value}`) }));

  function change(next: AgentAppearance | null) {
    setDraft(next);
    setOutcome(undefined);
  }

  function patch(changes: Partial<AvatarSettings>) {
    change({ ...value, settings: { ...settings, ...changes } });
  }

  function shuffle() {
    const pick = <T,>(options: readonly T[]) => options[Math.floor(Math.random() * options.length)]!;
    change({ shape: pick(avatarShapes).value, color: pick(avatarColors).value,
      settings: { ...settings, expression: pick(avatarExpressions).value, animation: pick(avatarAnimations).value } });
  }

  function editStep(index: number, next: Partial<{ state: AvatarStateId; duration: number }>) {
    patch({ sequence: settings.sequence.map((step, position) => position === index ? { ...step, ...next } : step) });
  }

  function moveStep(index: number, offset: -1 | 1) {
    const selected = settings.sequence[index];
    const destination = index + offset;
    if (!selected || !settings.sequence[destination]) return;
    const sequence = settings.sequence.filter((_, position) => index !== position);
    sequence.splice(destination, 0, selected);
    patch({ sequence });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || !dirty) return;
    setPending(true);
    const result = await mutate('PATCH', `/api/agents/${agentId}/appearance`, { appearance: draft }, response);
    setPending(false);
    if ('error' in result) { setOutcome(result.error); return; }
    setSaved(result.data.appearance);
    setDraft(result.data.appearance);
    setOutcome('saved');
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(13rem,1fr)]">
        <fieldset disabled={disabled} className="grid min-w-0 gap-6">
          <div className="grid gap-3">
            <h3 className="text-sm font-semibold">{t('character')}</h3>
            <div className="grid grid-cols-2 gap-2 min-[450px]:grid-cols-4">
              {avatarShapes.map(({ value: shape }) => (
                <Button variant="outline" key={shape} type="button" className="h-20 min-w-0 flex-col gap-0 px-1 text-xs aria-pressed:border-primary aria-pressed:bg-accent" aria-pressed={value.shape === shape} onClick={() => change({ ...value, shape })}>
                  <AgentAvatar agentId={agentId} appearance={{ ...value, shape, settings: { ...settings, animation: 'idle', animate: false } }} className="size-12" />
                  <span className="max-w-full break-words">{shapeLabel(shape)}</span>
                </Button>
              ))}
            </div>
          </div>
          <div className="grid gap-3">
            <h3 className="text-sm font-semibold">{t('color')}</h3>
            <div className="flex flex-wrap items-center gap-2">
              {avatarColors.map(({ value: color, key }) => (
                <Button key={color} type="button" variant="outline" size="icon" aria-label={t('namedColor', { color: t(`colors.${key}`) })} aria-pressed={value.color === color} onClick={() => change({ ...value, color })}
                  className="size-9 rounded-full p-1 aria-pressed:border-primary aria-pressed:ring-1 aria-pressed:ring-primary"><span className="size-full rounded-full border" style={{ backgroundColor: color }} /></Button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <Label htmlFor="agent-avatar-color">{t('customColor')}</Label>
              <Input type="color" id="agent-avatar-color" value={value.color} onChange={(event) => change({ ...value, color: event.currentTarget.value })} className="h-9 w-14 p-1" />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="agent-avatar-expression">{t('expression')}</Label>
              <Choice id="agent-avatar-expression" disabled={disabled} value={settings.expression} onChange={(expression) => patch({ expression: expression as AvatarSettings['expression'] })}
                items={avatarExpressions.map(({ value }) => ({ value, label: t(`expressions.${value}`) }))} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="agent-avatar-animation">{t('movement')}</Label>
              <Choice id="agent-avatar-animation" disabled={disabled} value={settings.animation} onChange={(animation) => patch({ animation: animation as AvatarSettings['animation'] })}
                items={[{ value: 'auto', label: t('automatic') }, { value: 'custom', label: t('customSequence') }, ...animations]} />
            </div>
          </div>
          {settings.animation === 'custom' && (
            <section className="grid gap-3 rounded-xl border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">{t('sequence')}</h3>
                <Button type="button" size="sm" variant="outline" disabled={settings.sequence.length === 12} onClick={() => patch({ sequence: [...settings.sequence, { state: 'thinking', duration: 2 }] })}>{t('addStep')}</Button>
              </div>
              {!settings.sequence.length && <p className="text-sm text-muted-foreground">{t('sequenceEmpty')}</p>}
              {settings.sequence.map((step, index) => (
                <div key={index} className="grid min-w-0 gap-2 rounded-lg bg-sidebar p-2 sm:grid-cols-[minmax(0,1fr)_6rem_auto]">
                  <div className="grid min-w-0 gap-1">
                    <Label htmlFor={`avatar-step-${index}`}>{t('step', { number: index + 1 })}</Label>
                    <Choice id={`avatar-step-${index}`} disabled={disabled} value={step.state} items={animations} onChange={(state) => editStep(index, { state: state as AvatarStateId })} />
                  </div>
                  <div className="grid gap-1">
                    <Label htmlFor={`avatar-duration-${index}`}>{t('seconds')}</Label>
                    <Input id={`avatar-duration-${index}`} type="number" min="0.6" max="8" step="0.1" value={step.duration} onChange={(event) => {
                      const duration = event.currentTarget.valueAsNumber;
                      if (Number.isFinite(duration)) editStep(index, { duration });
                    }} />
                  </div>
                  <div className="flex self-end">
                    <Button type="button" size="icon" variant="ghost" disabled={index === 0} aria-label={t('moveUp', { number: index + 1 })} onClick={() => moveStep(index, -1)}><ArrowUp aria-hidden="true" /></Button>
                    <Button type="button" size="icon" variant="ghost" disabled={index === settings.sequence.length - 1} aria-label={t('moveDown', { number: index + 1 })} onClick={() => moveStep(index, 1)}><ArrowDown aria-hidden="true" /></Button>
                    <Button type="button" size="icon" variant="ghost" aria-label={t('removeStep', { number: index + 1 })} onClick={() => patch({ sequence: settings.sequence.filter((_, position) => position !== index) })}><Trash2 aria-hidden="true" /></Button>
                  </div>
                </div>
              ))}
            </section>
          )}
          <div className="grid gap-3">
            <Label htmlFor="agent-avatar-speed">{t('speed', { value: settings.speed })}</Label>
            <Input type="range" id="agent-avatar-speed" min="0.25" max="2" step="0.05" value={settings.speed} onChange={(event) => patch({ speed: event.currentTarget.valueAsNumber })} className="h-7 border-0 p-0 accent-primary shadow-none" />
            <div className="flex flex-wrap gap-4">
              {(['animate', 'blink', 'followPointer'] as const).map((field) => <Label key={field} className="inline-flex items-center gap-2 font-normal"><input type="checkbox" checked={settings[field]} onChange={(event) => patch({ [field]: event.currentTarget.checked })} className="size-4 accent-primary" />{t(field)}</Label>)}
            </div>
          </div>
        </fieldset>
        <section className="order-first rounded-2xl border bg-sidebar p-4 xl:sticky xl:top-20 xl:order-last" aria-label={t('preview')}>
          <h3 className="text-sm font-semibold">{t('preview')}</h3>
          <div className="relative grid min-h-28 xl:min-h-46 place-items-center overflow-hidden rounded-xl">
            <div className="hero-grid absolute inset-0" aria-hidden="true" />
            <AgentAvatar agentId={agentId} appearance={draft} animated paused={!playing} className="relative size-28 xl:size-44" />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setPlaying(!playing)}>{playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}{t(playing ? 'pause' : 'play')}</Button>
            {editable && <Button type="button" variant="outline" size="sm" disabled={pending} onClick={shuffle}><Dices aria-hidden="true" />{t('shuffle')}</Button>}
          </div>
        </section>
      </div>
      {editable && <div className="bottom-0 z-10 flex min-w-0 flex-wrap sm:sticky items-center justify-between gap-2 border-t bg-card py-3">
        <Button type="button" size="sm" variant="ghost" disabled={pending || !draft} onClick={() => change(null)}><RotateCcw aria-hidden="true" />{t('reset')}</Button>
        <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
          {outcome === 'saved' && <p role="status" className="text-sm text-muted-foreground">{t('saved')}</p>}
          {outcome && outcome !== 'saved' && <p role="alert" className="text-sm text-danger">{errors(outcome)}</p>}
          <Button type="button" size="sm" variant="ghost" disabled={pending || !dirty} onClick={() => change(saved)}>{t('discard')}</Button>
          <Button type="submit" size="sm" className="max-sm:w-full" disabled={pending || !dirty}>{t(pending ? 'saving' : 'save')}</Button>
        </div>
      </div>}
    </form>
  );
}
