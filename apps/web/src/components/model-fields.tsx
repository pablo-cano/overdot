'use client';

import { generationProviders, generationProviderSchema, modelProvider, newAgentDefault, type AgentModel, type CatalogModel, type ReasoningEffort } from '@overdot/core';
import { useTranslations } from 'next-intl';
import { Choice, SearchChoice } from './ui/choice';
import { Label } from './ui/fields';

export function ModelFields({ prefix, providerLabel, models, choice, onChange }: {
  prefix: string; providerLabel: string; models: readonly CatalogModel[]; choice: AgentModel; onChange: (choice: AgentModel) => void;
}) {
  const t = useTranslations();
  const matching = models.filter((entry) => modelProvider(entry) === choice.provider);
  const selected = matching.find(({ id }) => id === choice.model);
  const efforts = selected?.efforts ?? [];
  const providerDefault = !!selected?.defaultEffort && efforts.includes(selected.defaultEffort);
  const providerId = `${prefix}-provider`;
  const modelId = `${prefix}-model`;
  const reasoningId = `${prefix}-reasoning`;
  return (
    <div className="grid min-w-0 gap-4">
      <div className="grid gap-2">
        <Label htmlFor={providerId}>{providerLabel}</Label>
        <Choice id={providerId} value={choice.provider} onChange={(value) => {
          const parsed = generationProviderSchema.safeParse(value);
          onChange(parsed.success ? newAgentDefault({ provider: parsed.data }, models) : { provider: 'deterministic' });
        }} items={[{ value: 'deterministic', label: t('Agents.deterministic') }, ...generationProviders.flatMap((provider) => {
          const authorized = models.some((entry) => modelProvider(entry) === provider);
          return authorized || provider === choice.provider ? [{ value: provider, label: t(`Agents.${provider}`), disabled: !authorized }] : [];
        })]} />
        {!models.length && <p className="text-xs leading-5 text-muted-foreground">{t('Agents.noModel')}</p>}
      </div>
      {choice.provider !== 'deterministic' && matching.length > 0 && (
        <div className="grid gap-2">
          <Label htmlFor={modelId}>{t(choice.provider === 'openai' ? 'Models.model' : 'Models.providerModel')}</Label>
          <SearchChoice id={modelId} value={choice.model ?? ''} items={matching.map(({ id }) => ({ value: id, label: id }))}
            onChange={(model) => onChange(model ? newAgentDefault({ provider: choice.provider, model }, matching.filter(({ id }) => id === model)) : { provider: choice.provider })} />
          {efforts.length > 0 && <>
            <Label htmlFor={reasoningId}>{t('Models.reasoning')}</Label>
            <Choice id={reasoningId} value={choice.reasoningEffort ?? 'default'} onChange={(value) => onChange({ ...choice, reasoningEffort: value === 'default' ? undefined : value as ReasoningEffort })}
              items={[...(providerDefault ? [{ value: 'default', label: t('Models.providerDefault') }] : []), ...efforts.map((effort) => ({ value: effort, label: selected?.maximum === 'high' && effort === 'high' ? t('Models.maximumHigh') : t(`Models.effort.${effort}`) }))]} />
          </>}
        </div>
      )}
    </div>
  );
}
