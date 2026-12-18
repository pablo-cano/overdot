'use client';

import { permitsModel, newAgentDefault, modelPreferenceSchema, type AgentModel, type ApiError, type OpenAIModel } from '@overdot/core';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { mutate } from '@/lib/http-client';
import { ModelFields } from './model-fields';

export function ModelSettingsForm({ preference, models }: { preference: AgentModel; models: readonly OpenAIModel[] }) {
  const t = useTranslations();
  const router = useRouter();
  const [saved, setSaved] = useState(preference);
  const [choice, setChoice] = useState(() => newAgentDefault(preference, models));
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState<ApiError | 'saved'>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = modelPreferenceSchema.safeParse({ ...choice, model: choice.model ?? undefined, reasoningEffort: choice.reasoningEffort ?? undefined });
    if (!data.success) { setStatus('invalid'); return; }
    setStatus(undefined);
    setPending(true);
    const result = await mutate('PATCH', '/api/settings/model', data.data, modelPreferenceSchema);
    setPending(false);
    if ('error' in result) setStatus(result.error);
    else { setSaved(result.data); setChoice(result.data); setStatus('saved'); router.refresh(); }
  }

  return (
    <form id="model-defaults" onSubmit={submit} className="grid min-w-0 scroll-mt-20 content-start gap-4 border-t pt-5 first:border-0 first:pt-0">
      <div>
        <h3 className="font-semibold tracking-tight">{t('Models.headline')}</h3>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">{t('Models.intro')}</p>
      </div>
      <ModelFields prefix="default" providerLabel={t('Models.defaultProvider')} models={models} choice={choice} onChange={setChoice} />
      {models.length > 0 && <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{t('Models.enabled', { models: models.map(({ id }) => id).join(', ') })}</p>}
      {saved.provider !== 'deterministic' && !permitsModel(saved, models) && <p className="text-sm text-muted-foreground">{t(models.length ? 'Models.unavailableChoice' : 'Models.fallback')}</p>}
      <Button type="submit" disabled={pending || !permitsModel(choice, models)} className="w-fit">{t(pending ? 'Settings.saving' : 'Models.save')}</Button>
      {status === 'saved' && <p role="status" className="text-sm text-brand-accent">{t('Models.saved')}</p>}
      {status && status !== 'saved' && <p role="alert" className="text-sm text-danger">{t(`Errors.${status}`)}</p>}
    </form>
  );
}
