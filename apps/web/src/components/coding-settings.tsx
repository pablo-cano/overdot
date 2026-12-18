'use client';

import { codingProvider, permitsModel, type ApiError, type OpenAIModel } from '@overdot/core';
import { codingProfileSchema, gatewayLimits, repositoryKnowledgeSchema, type CodingProfile } from '@overdot/core/coding';
import { repoReferencesSchema, repositoryReferenceKinds, type GitHubSource, type RepoReference } from '@overdot/core/trust';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { z } from 'zod';
import { mutate, post } from '@/lib/http-client';
import type { AgentOption } from './new-conversation';
import { Button } from './ui/button';
import { Checkbox } from './ui/checkbox';
import { SearchChoice } from './ui/choice';
import { Input, Label, Textarea } from './ui/fields';

export type CodingRepositoryOption = { id: string; name: string; branch: string | null; revision: string; protectedPlan: 'addition-v1' | 'repository-v1' | null; generic: boolean; knowledge: string;
  policyTitle: string | null; references: RepoReference[]; githubSource: GitHubSource | null;
};
const savedResponse = z.object({ saved: z.literal(true) });

export function CodingProfiles({ agents, repositories, profiles, models }: { agents: readonly AgentOption[]; repositories: readonly CodingRepositoryOption[]; profiles: readonly CodingProfile[]; models: readonly OpenAIModel[] }) {
  const t = useTranslations();
  const router = useRouter();
  const [values, setValues] = useState<CodingProfile>(() => forAgent(agents[0]?.id ?? ''));
  const [error, setError] = useState<ApiError>();
  const [status, setStatus] = useState<'saved' | 'revoked'>();
  const [pending, setPending] = useState(false);
  const agent = agents.find(({ id }) => id === values.agentId);
  const repo = repositories.find(({ id }) => id === values.repositoryId);
  const existing = profiles.some(({ agentId }) => agentId === values.agentId);
  const allowed = !!agent && codingProvider(agent.provider) && permitsModel(agent, models);

  function forAgent(agentId: string): CodingProfile {
    return profiles.find((row) => row.agentId === agentId) ?? { agentId, repositoryId: repositories.find(({ protectedPlan }) => protectedPlan)?.id ?? '', requests: 4, tokenBudget: 52000, outputTokens: 600, requireVerification: true };
  }

  async function save(remove: boolean) {
    if (pending) return;
    const parsed = codingProfileSchema.safeParse(values);
    if (!remove && !parsed.success) { setError('invalid'); return; }
    setPending(true); setError(undefined); setStatus(undefined);
    const result = await mutate(remove ? 'DELETE' : 'POST', '/api/coding/profiles', remove ? { agentId: values.agentId } : parsed.data, savedResponse);
    setPending(false);
    if ('error' in result) setError(result.error);
    else { setStatus(remove ? 'revoked' : 'saved'); router.refresh(); }
  }

  return <form onSubmit={(event) => { event.preventDefault(); void save(false); }} className="grid min-w-0 content-start gap-3 rounded-xl border border-border bg-card p-5">
    <h2 className="text-lg font-semibold">{t('Coding.profiles')}</h2>
    <p className="text-sm text-muted-foreground">{t('Coding.profileHint')}</p>
    <div className="grid gap-1.5"><Label htmlFor="coding-profile-agent">{t('Coding.profileAgent')}</Label><SearchChoice id="coding-profile-agent" value={values.agentId} onChange={(id) => { setValues(forAgent(id)); setStatus(undefined); setError(undefined); }} items={agents.map(({ id, name }) => ({ value: id, label: name ?? t('Agents.defaultName') }))} /></div>
    {agent && !codingProvider(agent.provider) && <p className="text-xs text-muted-foreground">{t('Coding.providerUnsupported')}</p>}
    {agent && <p className="text-xs text-muted-foreground">{agent.model ?? t('Coding.scripted')}{agent.reasoningEffort && ` · ${t(`Models.effort.${agent.reasoningEffort}`)}`}{agent.provider === 'openai' && ` · ${t('Coding.livePending')}`}</p>}
    <div className="grid gap-1.5"><Label htmlFor="coding-profile-repository">{t('Coding.profileRepository')}</Label><SearchChoice id="coding-profile-repository" value={values.repositoryId} onChange={(repositoryId) => setValues({ ...values, repositoryId })} items={repositories.map(({ id, name, revision, protectedPlan }) => ({ value: id, label: `${name} · ${revision.slice(0, 8)}`, disabled: agent?.provider === 'deterministic' && !protectedPlan }))} /></div>
    <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
      {([['requests', 1, gatewayLimits.requests], ['tokenBudget', 4096, gatewayLimits.tokens], ['outputTokens', 128, gatewayLimits.output]] as const).map(([field, min, max]) => <div key={field} className="grid min-w-0 gap-1.5">
        <Label htmlFor={`coding-profile-${field}`}>{t(`Coding.${field}`)}</Label>
        <Input id={`coding-profile-${field}`} type="number" min={min} max={max} required value={values[field] || ''} onChange={(event) => setValues({ ...values, [field]: event.currentTarget.valueAsNumber || 0 })} />
      </div>)}
    </div>
    <Label htmlFor="coding-verification" className="flex items-center gap-2"><Checkbox id="coding-verification" checked={values.requireVerification} onCheckedChange={(requireVerification) => setValues({ ...values, requireVerification: requireVerification === true })} />{t('Coding.requireVerification')}</Label>
    <p className="text-xs text-muted-foreground">{repo?.policyTitle ?? t(repo?.protectedPlan ? 'Coding.hasPlan' : 'Coding.noPlan')}</p>
    {error && <p role="alert" className="text-sm text-danger">{t(`Errors.${error}`)}</p>}
    {status && <p role="status" className="text-sm">{t(`Coding.${status}`)}</p>}
    <div className="flex flex-wrap gap-2"><Button type="submit" disabled={pending || !repo || !allowed || (!repo.protectedPlan && (values.requireVerification || agent?.provider === 'deterministic'))}>{t('Coding.saveProfile')}</Button>
      {existing && <Button type="button" variant="outline" disabled={pending} onClick={() => void save(true)}>{t('Coding.revokeProfile')}</Button>}</div>
  </form>;
}

export function RepositoryKnowledge({ repositories }: { repositories: readonly CodingRepositoryOption[] }) {
  const t = useTranslations();
  const router = useRouter();
  const [id, setId] = useState(repositories[0]?.id ?? '');
  const [text, setText] = useState(repositories[0]?.knowledge ?? '');
  const [state, setState] = useState<'saving' | 'saved'>();
  const [error, setError] = useState<ApiError>();

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state === 'saving') return;
    const parsed = repositoryKnowledgeSchema.safeParse({ repositoryId: id, text });
    if (!parsed.success) { setError('invalid'); return; }
    setState('saving'); setError(undefined);
    const response = await post('/api/coding/knowledge', parsed.data, savedResponse);
    if ('error' in response) { setState(undefined); setError(response.error); }
    else { setState('saved'); router.refresh(); }
  }

  return <form onSubmit={save} className="grid min-w-0 content-start gap-3 rounded-xl border border-border bg-card p-5">
    <h2 className="text-lg font-semibold">{t('Coding.knowledge')}</h2>
    <p id="coding-knowledge-hint" className="text-sm text-muted-foreground">{t('Coding.knowledgeHint')}</p>
    <div className="grid gap-1.5"><Label htmlFor="coding-knowledge-repository">{t('Coding.knowledgeRepository')}</Label><SearchChoice id="coding-knowledge-repository" value={id} onChange={(value) => { setId(value); setText(repositories.find((row) => row.id === value)?.knowledge ?? ''); setState(undefined); setError(undefined); }} items={repositories.map((repo) => ({ value: repo.id, label: `${repo.name} · ${repo.revision.slice(0, 8)}` }))} /></div>
    <div className="grid gap-1.5"><Label htmlFor="coding-knowledge-text">{t('Coding.knowledgeText')}</Label><Textarea id="coding-knowledge-text" aria-describedby="coding-knowledge-hint" value={text} onChange={(event) => { setText(event.currentTarget.value); setState(undefined); }} maxLength={800} /></div>
    {error && <p role="alert" className="text-sm text-danger">{t(`Errors.${error}`)}</p>}
    {state === 'saved' && <p role="status" className="text-sm">{t('Coding.saved')}</p>}
    <Button className="w-fit" type="submit" disabled={state === 'saving' || !id}>{t('Coding.saveKnowledge')}</Button>
  </form>;
}

export function RepositoryReferences({ repositories }: { repositories: readonly CodingRepositoryOption[] }) {
  const t = useTranslations();
  const router = useRouter();
  const [id, setId] = useState(repositories[0]?.id ?? '');
  const [kind, setKind] = useState<RepoReference['kind']>('architecture');
  const first = repositories[0]?.references.find((item) => item.kind === 'architecture');
  const [source, setSource] = useState(first?.source ?? '');
  const [text, setText] = useState(first?.text ?? '');
  const [error, setError] = useState<ApiError>();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const records = repositories.find((repo) => repo.id === id)?.references ?? [];
  function selectRecord(next: RepoReference['kind'], current = records) {
    const record = current.find((item) => item.kind === next);
    setKind(next); setSource(record?.source ?? ''); setText(record?.text ?? ''); setSaved(false); setError(undefined);
  }
  async function save(remove: boolean) {
    const rest = records.filter((row) => row.kind !== kind);
    const checked = repoReferencesSchema.safeParse({ repositoryId: id, records: remove ? rest : [...rest, { kind, source, text }] });
    if (!checked.success) { setError('invalid'); return; }
    setError(undefined); setBusy(true);
    const result = await post('/api/coding/references', checked.data, savedResponse);
    setBusy(false);
    if ('error' in result) setError(result.error);
    else { if (remove) selectRecord(kind, rest); setSaved(true); router.refresh(); }
  }
  return <form onSubmit={(event) => { event.preventDefault(); void save(false); }} className="grid min-w-0 content-start gap-3 rounded-xl border border-border bg-card p-5">
    <h2 className="text-lg font-semibold">{t('Repository.references')}</h2>
    <p className="text-sm text-muted-foreground">{t('Repository.referenceHint')}</p>
    <div className="grid gap-1.5"><Label htmlFor="repo-reference-revision">{t('Repository.referenceRevision')}</Label><SearchChoice id="repo-reference-revision" value={id} onChange={(value) => { setId(value); selectRecord(kind, repositories.find((repo) => repo.id === value)?.references ?? []); }} items={repositories.map((repo) => ({ value: repo.id, label: `${repo.name} · ${repo.revision.slice(0, 8)}` }))} /></div>
    <div className="grid gap-1.5"><Label htmlFor="repo-reference-kind">{t('Repository.referenceKind')}</Label><SearchChoice id="repo-reference-kind" value={kind} onChange={(value) => selectRecord(value as RepoReference['kind'])} items={repositoryReferenceKinds.map((value) => ({ value, label: t(`Repository.kinds.${value}`) }))} /></div>
    <div className="grid gap-1.5"><Label htmlFor="repo-reference-source">{t('Repository.referenceSource')}</Label><Input id="repo-reference-source" value={source} onChange={(value) => setSource(value.currentTarget.value)} maxLength={100} required /></div>
    <div className="grid gap-1.5"><Label htmlFor="repo-reference-text">{t('Repository.referenceText')}</Label><Textarea id="repo-reference-text" value={text} onChange={(value) => setText(value.currentTarget.value)} maxLength={520} required /></div>
    {error && <p role="alert" className="text-sm text-danger">{t(`Errors.${error}`)}</p>}
    {saved && <p role="status" className="text-sm">{t('Repository.referenceSaved')}</p>}
    <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy || !id}>{t('Repository.saveReference')}</Button>
      {records.some((row) => row.kind === kind) && <Button variant="outline" type="button" disabled={busy} onClick={() => void save(true)}>{t('Repository.removeReference')}</Button>}</div>
  </form>;
}
