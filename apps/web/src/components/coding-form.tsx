'use client';

import { codingProvider, permitsModel, taskConfirmationSchema, type ApiError, type OpenAIModel } from '@overdot/core';
import { codingTaskInput, type CodingProfile } from '@overdot/core/coding';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type FormEvent, useRef, useState } from 'react';
import { post } from '@/lib/http-client';
import type { CodingRepositoryOption } from './coding-settings';
import type { AgentOption } from './new-conversation';
import { Checkbox } from './ui/checkbox';
import { Button } from './ui/button';
import { SearchChoice } from './ui/choice';
import { Label, Textarea } from './ui/fields';

export function CodingForm({ repositories, profiles, agents, models }: { repositories: readonly CodingRepositoryOption[]; profiles: readonly CodingProfile[]; agents: readonly AgentOption[]; models: readonly OpenAIModel[] }) {
  const t = useTranslations();
  const router = useRouter();
  const [id, setId] = useState(repositories[0]?.id ?? '');
  const [objective, setObjective] = useState('');
  const [chosenAgent, setChosenAgent] = useState('legacy');
  const [share, setShare] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError>();
  const receipt = useRef<{ key: string; requestId: string }>(null);
  const repository = repositories.find((row) => row.id === id);
  const matches = profiles.filter(({ repositoryId }) => repositoryId === id).flatMap(({ agentId }) => agents.find((agent) => agent.id === agentId && codingProvider(agent.provider) && permitsModel(agent, models)) ?? []);
  const agent = matches.find((entry) => entry.id === chosenAgent);
  const canSubmit = agent || (!repository?.generic && chosenAgent === 'legacy');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !canSubmit) return;
    const params = { repositoryId: id, agentId: agent?.id, objective, includeRepositoryKnowledge: !!agent && share };
    const key = JSON.stringify(params);
    if (receipt.current?.key !== key) receipt.current = { key, requestId: crypto.randomUUID() };
    const parsed = codingTaskInput.safeParse({ requestId: receipt.current.requestId, ...params });
    if (!parsed.success) { setError('invalid'); return; }
    setError(undefined);
    setPending(true);
    const result = await post('/api/coding/tasks', parsed.data, taskConfirmationSchema);
    setPending(false);
    if ('error' in result) setError(result.error);
    else router.push(`/workspace/tasks/${result.data.id}`);
  }
  return (
    <form onSubmit={submit} className="grid min-w-0 content-start gap-4 rounded-xl border border-border bg-card p-5">

      <div className="grid gap-1.5"><Label htmlFor="coding-repository">{t('Coding.repository')}</Label><SearchChoice id="coding-repository" value={id} onChange={(value) => { setId(value); setChosenAgent('legacy'); setShare(false); }} items={repositories.map(({ id, name, revision }) => ({ value: id, label: `${name} · ${revision.slice(0, 8)}` }))} /></div>
      {repository && <div className="text-xs text-muted-foreground"><p>{t('Coding.branch')} · {repository.branch ?? t('Coding.detached')}</p><details className="mt-1"><summary className="cursor-pointer">{t('Hub.revision')}</summary><p className="font-mono [overflow-wrap:anywhere]">{repository.revision}</p></details></div>}
      {(matches.length > 0 || repository?.generic) && <div className="grid gap-1.5"><Label htmlFor="coding-run-profile">{t('Coding.runProfile')}</Label><SearchChoice id="coding-run-profile" value={chosenAgent} onChange={(value) => { setChosenAgent(value); setShare(false); }} items={[
        ...(repository?.generic ? [] : [{ value: 'legacy', label: t('Coding.mode') }]),
        ...matches.map(({ id: value, name, model }) => ({ value, label: `${name ?? t('Agents.defaultName')} · ${model ?? t('Coding.scripted')}` })),
      ]} />{agent?.provider === 'openai' && <p className="text-xs text-muted-foreground">{t('Coding.livePending')}</p>}</div>}
      {agent && (!!repository?.knowledge || !!repository?.references.length) && <Label htmlFor="coding-share-knowledge" className="flex items-center gap-2"><Checkbox id="coding-share-knowledge" checked={share} onCheckedChange={(checked) => setShare(checked === true)} />{t('Coding.shareKnowledge')}</Label>}
      <div className="grid gap-1.5"><Label htmlFor="coding-objective">{t('Tasks.objective')}</Label><Textarea id="coding-objective" value={objective} maxLength={4000} onChange={(event) => setObjective(event.target.value)} required /></div>
      {repository?.protectedPlan==='addition-v1'&&!objective&&<Button type="button" className="w-fit" size="sm" variant="outline" onClick={()=>setObjective(t('Hub.example'))}>{t('Hub.codeExample')}</Button>}
      <p className="text-sm text-muted-foreground">{t(!agent && !repository?.generic ? 'Exchange.demo' : repository?.generic && !matches.length ? 'Exchange.noAccess' : 'Hub.codeNote')}</p>
      {error && <p role="alert" className="text-sm text-danger">{t(`Errors.${error}`)}</p>}
      <Button type="submit" disabled={pending || !repository || !canSubmit || !objective.trim()} className="w-fit">{t(agent || repository?.generic ? 'Coding.queueScoped' : 'Coding.queue')}</Button>
    </form>
  );
}
