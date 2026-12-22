'use client';

import { dotAppearance } from './appearance';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { z } from 'zod';
import { limits } from '@overdot/core';
import { avatarColors, avatarShapes, type AgentAppearance } from '@overdot/core/appearance';
import { post } from '@/lib/http-client';
import { AgentAvatar } from '../agent-avatar';
import type { AgentOption } from '../new-conversation';
import { ActionDialog } from '../ui/action-dialog';
import { Button } from '../ui/button';
import { Input } from '../ui/fields';
import { useDotView } from './view';

export function Personalize({ agent, small = false }: { agent: AgentOption; small?: boolean }) {
  const t = useTranslations();
  const router = useRouter();
  const { manage } = useDotView();
  const original = dotAppearance(agent.id, agent.appearance, agent.name);
  const [look, preview] = useState(original);
  const [name, rename] = useState(agent.name ?? '');
  const [visible, show] = useState(false);
  const [busy, wait] = useState(false);
  const [failed, fail] = useState(false);
  const label = t('Dot.custom', { name: agent.name ?? 'Dot' });
  const avatar = (
    <AgentAvatar
      agentId={agent.id}
      appearance={original}
      motion={small ? undefined : 'welcome'}
      className={small ? 'size-10 bg-transparent' : 'size-[clamp(7.5rem,20dvh,11rem)] bg-transparent'}
    />
  );
  if (!manage) return avatar;
  return (
    <>
      <button
        type="button"
        className="shrink-0 rounded-full focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={label}
        title={label}
        onClick={() => {
          rename(agent.name ?? '');
          preview(original);
          show(true);
          fail(false);
        }}
      >
        {avatar}
      </button>
      <ActionDialog external label={label} open={visible} busy={busy} onOpenChange={show}>
        <form
          className="mx-auto grid max-w-sm justify-items-center gap-4"
          onSubmit={async (event) => {
            event.preventDefault();
            if (busy) return;
            wait(true);
            const saved = await post(
              '/api/dot/appearance',
              { agentId: agent.id, appearance: look, name: name.trim() || null },
              z.object({ saved: z.literal(true) }),
            );
            wait(false);
            if ('error' in saved) fail(true);
            else {
              show(false);
              router.refresh();
            }
          }}
        >
          <AppearancePicker id={agent.id} look={look} preview={preview} />
          <label className="w-full text-sm">
            {t('Agents.name')}
            <Input
              className="mt-1"
              placeholder="Dot"
              value={name}
              onChange={(e) => rename(e.target.value)}
              maxLength={limits.name}
            />
          </label>
          {failed && <p role="alert">{t('Errors.unexpected')}</p>}
          <div className="flex gap-2">
            <Button type="button" disabled={busy} variant="ghost" onClick={() => show(false)}>
              {t('Common.cancel')}
            </Button>
            <Button type="submit" disabled={busy}>
              {t('Common.save')}
            </Button>
          </div>
        </form>
      </ActionDialog>
    </>
  );
}

export function AppearancePicker({
  id,
  look,
  preview,
}: {
  id: string;
  look: AgentAppearance;
  preview: (value: AgentAppearance) => void;
}) {
  const t = useTranslations();
  return (
    <>
      <AgentAvatar agentId={id} appearance={look} className="size-28 bg-transparent" />
      <div className="flex flex-wrap justify-center">
        {avatarColors.map(({ value, key }) => (
          <button
            type="button"
            className="grid size-11 place-items-center rounded-full"
            aria-label={t(`AgentAppearance.colors.${key}`)}
            key={key}
            aria-pressed={look.color === value}
            onClick={() => preview({ ...look, color: value })}
          >
            <span
              className={
                'size-7 rounded-full ' +
                (look.color === value ? 'ring-2 ring-foreground ring-offset-2 ring-offset-card' : '')
              }
              style={{ backgroundColor: value }}
            />
          </button>
        ))}
      </div>
      <div className="flex flex-wrap justify-center">
        {avatarShapes.map(({ value }) => (
          <button
            type="button"
            aria-label={t(`AgentAppearance.shapes.${value}`)}
            aria-pressed={look.shape === value}
            key={value}
            className="grid size-11 place-items-center rounded-xl aria-pressed:ring-2 aria-pressed:ring-ring"
            onClick={() => preview({ ...look, shape: value })}
          >
            <AgentAvatar agentId={id} appearance={{ ...look, shape: value }} className="size-9 bg-transparent" />
          </button>
        ))}
      </div>
    </>
  );
}
