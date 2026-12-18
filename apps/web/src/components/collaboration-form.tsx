'use client';

import { collaborationSchema, executionLimits, type ApiError, type Collaboration } from '@overdot/core';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { mutate } from '@/lib/http-client';
import { Button } from './ui/button';
import { Checkbox } from './ui/checkbox';
import { Choice, SearchChoice } from './ui/choice';
import { Label } from './ui/fields';

export function CollaborationForm({ id, initial, agents }: {
  id: string; initial: Collaboration; agents: { id: string; name: string | null; accepted: boolean }[];
}) {
  const t = useTranslations('Collaboration');
  const errors = useTranslations('Errors');
  const agentText = useTranslations('Agents');
  const [values, setValues] = useState(initial);
  const [status, setStatus] = useState<ApiError | 'saved'>();
  const [pending, setPending] = useState(false);
  const label = (id: string) => {
    const agent = agents.find((item) => item.id === id);
    return `${agent?.name ?? agentText('defaultName')} · ${id.slice(-6)}`;
  };
  const candidates = agents.filter((agent) => agent.accepted && !values.collaborators.includes(agent.id));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setStatus(undefined);
    const result = await mutate('PATCH', `/api/agents/${id}/collaboration`, values, collaborationSchema);
    if ('error' in result) setStatus(result.error);
    else { setValues(result.data); setStatus('saved'); }
    setPending(false);
  }

  return (
    <form onSubmit={submit} className="grid min-w-0 gap-4 rounded-2xl border bg-card p-4 sm:p-7">
      <header className="space-y-1.5">
        <h2 className="text-xl font-semibold tracking-tight">{t('settings')}</h2>
        <p className="text-sm text-muted-foreground">{t('settingsHint')}</p>
      </header>
      <div className="flex items-start gap-2">
        <Checkbox id="accept-delegation" checked={values.acceptDelegation} onCheckedChange={(checked) => setValues((prior) => ({ ...prior, acceptDelegation: checked === true }))} />
        <Label htmlFor="accept-delegation">{t('accept')}</Label>
      </div>
      <div className="flex items-start gap-2">
        <Checkbox id="allow-knowledge" checked={values.knowledgeAccess} onCheckedChange={(checked) => setValues((prior) => ({ ...prior, knowledgeAccess: checked === true }))} />
        <Label htmlFor="allow-knowledge">{t('knowledge')}</Label>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="max-children">{t('childrenLimit')}</Label>
        <Choice id="max-children" value={String(values.maxChildren)} onChange={(value) => setValues((prior) => ({ ...prior, maxChildren: Number(value) }))}
          items={Array.from({ length: executionLimits.children + 1 }, (_, index) => ({ value: String(index), label: index ? String(index) : t('disabled') }))} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="max-tool-calls">{t('toolLimit')}</Label>
        <Choice id="max-tool-calls" value={String(values.toolLimit)} onChange={(value) => setValues((prior) => ({ ...prior, toolLimit: Number(value) }))}
          items={Array.from({ length: executionLimits.toolCalls }, (_, index) => ({ value: String(index + 1), label: String(index + 1) }))} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="collaborator-picker">{t('addCollaborator')}</Label>
        <SearchChoice id="collaborator-picker" value="" items={candidates.map(({ id }) => ({ value: id, label: label(id) }))}
          disabled={!candidates.length || values.collaborators.length >= executionLimits.collaborators}
          onChange={(value) => { if (value) setValues((prior) => ({ ...prior, collaborators: [...new Set([...prior.collaborators, value])] })); }} />
        {!candidates.length && <p className="text-xs text-muted-foreground">{t('noCandidates')}</p>}
        {!!values.collaborators.length && <ul className="grid gap-2">
          {values.collaborators.map((id) => (
            <li key={id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-2 text-sm">
              <span dir="auto" className="[overflow-wrap:anywhere]">{label(id)}</span>
              <Button type="button" variant="outline" size="sm" aria-label={t('removeNamed', { name: label(id) })}
                onClick={() => setValues((prior) => ({ ...prior, collaborators: prior.collaborators.filter((item) => item !== id) }))}>{t('remove')}</Button>
            </li>
          ))}
        </ul>}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3 border-t pt-4">
        {status === 'saved' && <p role="status" className="mr-auto text-sm text-brand-accent">{t('saved')}</p>}
        {status && status !== 'saved' && <p role="alert" className="mr-auto text-sm text-danger">{errors(status)}</p>}
        <Button type="submit" disabled={pending || (values.maxChildren > 0 && !values.collaborators.length)}>{t('save')}</Button>
      </div>
    </form>
  );
}
