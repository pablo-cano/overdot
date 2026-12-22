'use client';

import { useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { limits, permitsModel, resourceIdSchema, type ApiError, type OpenAIModel } from '@overdot/core';
import { defaultAgentAppearance } from '@overdot/core/appearance';
import { post } from '@/lib/http-client';
import { Button } from '../ui/button';
import { Input, Textarea } from '../ui/fields';
import type { AgentOption } from '../new-conversation';
import { AppearancePicker } from './personalize';
import { dotPurpose } from './intent';

export function CreateDot({
  agent,
  text,
  go,
  models,
}: {
  agent: AgentOption;
  text: string;
  go: (path: string) => void;
  models: readonly OpenAIModel[];
}) {
  const t = useTranslations();
  const router = useRouter();
  const seed = dotPurpose(text);
  const [name, rename] = useState(seed.name.slice(0, limits.name));
  const [instructions, edit] = useState(seed.purpose);
  const [look, preview] = useState(() => ({ ...defaultAgentAppearance(text), color: '#35a9a5' }));
  const [busy, wait] = useState(false);
  const submitting = useRef(false);
  const [error, fail] = useState<ApiError>();
  const [created, done] = useState<string>();
  const allowed = permitsModel(agent, models);
  if (created)
    return (
      <div className="grid gap-3">
        <p role="status">{t('Agents.saved')}</p>
        <Button onClick={() => go('/workspace?agent=' + created)}>{t('Agents.chatNamed', { name })}</Button>
      </div>
    );
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        if (submitting.current || !allowed || !name.trim() || instructions.length > limits.instructions) return;
        submitting.current = true;
        wait(true);
        fail(undefined);
        const result = await post(
          '/api/agents',
          {
            name,
            instructions,
            appearance: look,
            provider: agent.provider,
            model: agent.model ?? undefined,
            reasoningEffort: agent.reasoningEffort ?? undefined,
          },
          resourceIdSchema,
        );
        submitting.current = false;
        wait(false);
        if ('error' in result) fail(result.error);
        else {
          done(result.data.id);
          router.refresh();
        }
      }}
    >
      <fieldset disabled={busy} className="grid min-w-0 justify-items-center gap-3">
        <AppearancePicker id={agent.id} look={look} preview={preview} />
        <label className="w-full">
          {t('Agents.name')}
          <Input required maxLength={limits.name} value={name} onChange={(event) => rename(event.target.value)} />
        </label>
        <label className="w-full">
          {t('Dot.purpose')}
          <Textarea
            maxLength={limits.instructions}
            value={instructions}
            onChange={(event) => edit(event.target.value)}
          />
        </label>
        <p className="break-words text-sm text-muted-foreground">
          {t(`Agents.${agent.provider}`)} {agent.model}
        </p>
        {!allowed && <p role="alert">{t('Models.unavailableChoice')}</p>}
        {instructions.length > limits.instructions && <p role="alert">{t('Agents.instructionsInvalid')}</p>}
        {error && <p role="alert">{t(`Errors.${error}`)}</p>}
        <Button type="submit" disabled={!allowed || !name.trim() || instructions.length > limits.instructions}>
          {t('Dot.create')}
        </Button>
      </fieldset>
    </form>
  );
}
