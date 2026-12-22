'use client';
import { limits, permitsModel, type CatalogModel } from '@overdot/core';
import { useLocale, useTranslations } from 'next-intl';
import { AgentForm } from './agent-form';
import { AutomationForm } from './automation-form';
import type { AgentOption } from './new-conversation';
import { ActionDialog } from './ui/action-dialog';
import { useRouter } from 'next/navigation';
import { useWorkspaceDraft } from './workspace-session';
import { Button } from './ui/button';
import { useState } from 'react';
import { inferRule, proposedAgent } from '@overdot/core';

export function ScheduleDraft({
  message,
  agent,
  zone = 'UTC',
  disabled = false,
}: {
  message: string;
  agent: Pick<AgentOption, 'id' | 'name'>;
  zone?: string;
  disabled?: boolean;
}) {
  const locale = useLocale(),
    t = useTranslations();
  const days = Array.from({ length: 7 }, (_, i) =>
    new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2026, 0, i + 5)),
  );
  return (
    <ActionDialog wide label={t('Workflows.schedule')}>
      <AutomationForm
        seed={{
          objective: message,
          name: message.split('\n')[0]!.slice(0, 80),
          rule: inferRule(message, zone) ?? { kind: 'once', date: '', time: '' },
        }}
        defaultZone={zone}
        days={days}
        zones={[...new Set([zone, 'UTC', ...Intl.supportedValuesOf('timeZone')])]}
        agentOptions={[
          { id: agent.id, label: agent.name ?? t('Agents.defaultName'), disabled, knowledge: false },
        ]}
        projects={[]}
        allowResearch={false}
      />
    </ActionDialog>
  );
}
export function ChatDrafts({
  omitSchedule,
  messages,
  reply,
  ask,
  draft,
  model,
  models,
  zone,
}: {
  omitSchedule?:boolean;
  messages: string[];
  reply: string;
  ask: (request: string) => void;
  draft: string;
  model: AgentOption;
  models: readonly CatalogModel[];
  zone?: string;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [open, show] = useState(false);
  const proposed = !draft.trim() ? proposedAgent(reply) : undefined;
  const request = t('Workflows.requestAgent');
  const [, savePage] = useWorkspaceDraft('pageSeed', '');
  const text = draft.trim() || messages.at(-1)?.trim();
  if (!text) return null;
  const inputs = draft.trim() ? [text] : messages.slice(-3);
  const instructions = inputs.join('\n\n').slice(-limits.instructions);
  const role = inputs[0]!
    .replace(
      /^(?:crea (?:un )?agente (?:que |para )?|act[uú]a como |create an? agent (?:to |that )?|act as |agis comme |agisci come |du bist )/iu,
      '',
    )
    .split(/[.!?\n]/u)[0]!
    .trim();
  return (
    <div className="flex flex-wrap gap-2 pb-1">
      <ActionDialog open={open} onOpenChange={show} label={t('Workflows.agent')} wide>
        <p className="mb-3 text-sm">{t(proposed ? 'Workflows.generated' : 'Workflows.review')}</p>
        {!proposed && model.provider !== 'deterministic' && (
          <Button
            type="button"
            className="mb-3 whitespace-normal"
            disabled={draft.trim().length + request.length + 2 > limits.prompt}
            variant="outline"
            onClick={() => {
              ask(request);
              show(false);
            }}
          >
            {t('Workflows.prepare')}
          </Button>
        )}
        <AgentForm
          trialBase={model.id}
          seed={proposed ?? { instructions, name: role.slice(0, limits.name), description: text.slice(0, 300) }}
          models={models}
          defaultChoice={model}
        />
      </ActionDialog>
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          savePage(() => text.slice(0, 2500));
          router.push('/workspace/pages');
        }}
      >
        {t('Advance.new')}
      </Button>
      {!omitSchedule&&<ScheduleDraft message={text} agent={model} zone={zone} disabled={!permitsModel(model, models)} />}
    </div>
  );
}
