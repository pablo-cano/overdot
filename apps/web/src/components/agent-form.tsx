'use client';
import {LocalDraft} from './local-draft';

import { ArrowRight, Save } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import {
  type AgentModel,
  type ApiError,
  type OpenAIModel,
  createAgentSchema,
  resourceIdSchema,
  limits,
  permitsModel,
} from '@overdot/core';
import { mutate } from '@/lib/http-client';
import { TestAgent } from './flows';
import { ModelFields } from './model-fields';
import { ActionDialog } from './ui/action-dialog';
import { Button } from './ui/button';
import { Input, Label, Textarea } from './ui/fields';

export type EditableAgent = AgentModel & {
  id: string;
  name: string | null;
  description: string;
  instructions: string;
};
const valuesOf = (agent: EditableAgent | undefined, choice: AgentModel, fallback: string) => ({
  name: agent?.name ?? (agent ? fallback : ''),
  description: agent?.description ?? '',
  instructions: agent?.instructions ?? '',
  provider: choice.provider,
  model: choice.model ?? undefined,
  reasoningEffort: choice.reasoningEffort ?? undefined,
});
type Draft = ReturnType<typeof valuesOf>;

export function AgentForm({
  trialBase,
  seed,
  models,
  defaultChoice = { provider: 'deterministic' },
  agent,
}: {
  trialBase?: string;
  seed?: Pick<Draft, 'instructions' | 'description' | 'name'>;
  models: readonly OpenAIModel[];
  defaultChoice?: AgentModel;
  agent?: EditableAgent;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [saved, setSaved] = useState<EditableAgent>();
  const [draft, setDraft] = useState<Draft | undefined>(() =>
    seed ? { ...valuesOf(undefined, defaultChoice, seed.name), ...seed } : undefined,
  );
  const [created, setCreated] = useState<string>();
  const [review, setReview] = useState(false);
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState<ApiError | 'saved'>();
  const current = saved ?? agent;
  const original = valuesOf(current, current ?? defaultChoice, t('Agents.defaultName'));
  const values = draft ?? original;
  const dirty = JSON.stringify(values) !== JSON.stringify(original);
  const available = permitsModel(values, models);
  const invalidInstructions =
    values.instructions.length > limits.instructions || values.instructions.includes('\0');
  const invalidName = status === 'invalid' && !values.name.trim();

  function change(update: Partial<Draft>) {
    setDraft({ ...values, ...update });
    setStatus(undefined);
  }

  async function submit(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (pending || !available) return;
    const parsed = createAgentSchema.safeParse(values);
    if (!parsed.success || invalidInstructions) {
      setStatus('invalid');
      return;
    }
    if (!agent && event) {
      setReview(true);
      return;
    }
    setReview(false);
    setStatus(undefined);
    setPending(true);
    const payload =
      agent && parsed.data.name === original.name ? { ...parsed.data, name: undefined } : parsed.data;
    const result = await mutate(
      agent ? 'PATCH' : 'POST',
      agent ? `/api/agents/${agent.id}` : '/api/agents',
      payload,
      resourceIdSchema,
    );
    setPending(false);
    if ('error' in result) {
      setStatus(result.error);
      return;
    }
    if (agent) {
      const { description, instructions, provider, model, reasoningEffort } = parsed.data;
      setSaved({
        id: agent.id,
        name: payload.name ?? current?.name ?? null,
        description: description ?? '',
        instructions,
        provider,
        model,
        reasoningEffort,
      });
      setDraft(undefined);
      setStatus('saved');
      router.refresh();
    } else {
      setCreated(result.data.id);
      router.refresh();
    }
  }

  if (created)
    return (
      <section className="space-y-4 rounded-2xl border bg-card p-4 sm:p-7">
        <h2 dir="auto" className="text-xl font-semibold [overflow-wrap:anywhere]">
          {values.name.trim()}
        </h2>
        <p role="status" className="text-sm">
          {t('Agents.saved')}
        </p>
        <Button asChild>
          <Link href={`/workspace/agents/${created}`}>
            {t('Agents.viewConfiguration')}
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </section>
    );

  return (
    <form noValidate onSubmit={submit} className="grid min-w-0 rounded-2xl border bg-card">
      <div className="min-w-0 p-4 sm:p-7">
        <fieldset disabled={pending} className="grid min-w-0 gap-4 [&_[data-slot=select-trigger]]:h-11">
          <legend className="mb-5 text-xl font-semibold tracking-tight">{t('Agents.identity')}</legend>
          <div className="grid gap-2 sm:grid-cols-2 sm:gap-4">
            <div className="grid content-start gap-2">
              <Label htmlFor="agent-name">{t('Agents.name')}</Label>
              <Input
                id="agent-name"
                name="name"
                value={values.name}
                onChange={(event) => change({ name: event.currentTarget.value })}
                maxLength={limits.name}
                required
                aria-invalid={invalidName || undefined}
                aria-describedby={invalidName ? 'agent-name-error' : undefined}
                className="h-11 rounded-[10px]"
              />
              {invalidName && (
                <p id="agent-name-error" className="text-sm text-danger">
                  {t('Agents.nameRequired')}
                </p>
              )}
            </div>
            <div className="grid content-start gap-2">
              <Label htmlFor="agent-description">{t('Agents.description')}</Label>
              <Input
                id="agent-description"
                name="description"
                value={values.description}
                onChange={(event) => change({ description: event.currentTarget.value })}
                maxLength={300}
                className="h-11 rounded-[10px]"
              />
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="instructions">{t('Agents.instructions')}</Label>
            <Textarea
              id="instructions"
              name="instructions"
              value={values.instructions}
              onChange={(event) => change({ instructions: event.currentTarget.value })}
              maxLength={limits.instructions}
              dir="auto"
              aria-invalid={invalidInstructions || undefined}
              aria-describedby={`instructions-hint instructions-count${invalidInstructions ? ' instructions-error' : ''}`}
              className="min-h-32 resize-y rounded-[10px]"
            />
            <div className="flex flex-wrap justify-between gap-1 text-xs leading-5 text-muted-foreground">
              <p id="instructions-hint">{t('Agents.instructionsHint')}</p>
              <p id="instructions-count" className="tabular-nums">
                {t('Agents.length', { count: values.instructions.length, limit: limits.instructions })}
              </p>
            </div>
            <LocalDraft slot={'instructions:'+(agent?.id??'new')} value={values.instructions} disabled={pending} restore={value=>{
              if(value.length>limits.instructions)return false;
              change({instructions:value});return true;
            }}/>
            {invalidInstructions && (
              <p id="instructions-error" className="text-sm text-danger">
                {t('Agents.instructionsInvalid')}
              </p>
            )}
          </div>
          {trialBase && (
            <TestAgent key={JSON.stringify(values)} base={trialBase} values={values} available={available} />
          )}
          <ModelFields
            prefix="agent"
            providerLabel={t('Agents.provider')}
            models={models}
            choice={values}
            onChange={(choice) =>
              change({
                provider: choice.provider,
                model: choice.model ?? undefined,
                reasoningEffort: choice.reasoningEffort ?? undefined,
              })
            }
          />
          {!available && <p className="text-sm text-danger">{t('Models.unavailableChoice')}</p>}
        </fieldset>
      </div>
      <div className="bottom-0 z-10 flex min-w-0 flex-wrap sm:sticky items-center justify-between gap-3 rounded-b-2xl border-t bg-card px-4 py-3 sm:px-7">
        <div className="min-w-0 flex-1 basis-44 text-xs leading-5 text-muted-foreground empty:hidden [overflow-wrap:anywhere]">
          {!status && agent && <span>{t(dirty ? 'Agents.unsaved' : 'Agents.current')}</span>}
          {status === 'saved' && <p role="status">{t('Agents.updated')}</p>}
          {status && status !== 'saved' && (
            <p role="alert" className="text-danger">
              {t(`Errors.${status}`)}
            </p>
          )}
        </div>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          {agent && dirty && (
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              onClick={() => {
                setDraft(undefined);
                setStatus(undefined);
              }}
            >
              {t('Agents.discard')}
            </Button>
          )}
          <Button type="submit" disabled={pending || !available || (!!agent && !dirty)}>
            <Save aria-hidden="true" />
            {t(pending ? 'Agents.saving' : 'Agents.save')}
          </Button>
        </div>
      </div>
      <ActionDialog external open={review} onOpenChange={setReview} label={t('Exchange.confirmAgent')}>
        <div className="grid gap-4 text-sm">
          <div className="rounded-xl bg-sidebar p-4 [overflow-wrap:anywhere]">
            <p className="font-semibold">{values.name}</p>
            <p className="text-muted-foreground">
              {t(`Agents.${values.provider}`)} {values.model}
            </p>
            {values.description && <p className="mt-2">{values.description}</p>}
          </div>
          <p>{t('Exchange.agentHint')}</p>
          <Button type="button" disabled={pending} onClick={() => void submit()}>
            {t('Exchange.saveAgent')}
          </Button>
        </div>
      </ActionDialog>
    </form>
  );
}
