'use client';

import type { ApiError } from '@overdot/core';
import { githubJobResult, type GitHubJobResult, type GitHubRepository, type GitHubRequest } from '@overdot/core/trust';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { z } from 'zod';
import { post } from '@/lib/http-client';
import { Button } from './ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { SearchChoice } from './ui/choice';
import { Label } from './ui/fields';

const receipt = z.union([z.object({ id: z.uuid() }), z.object({ saved: z.literal(true) })]);
const jobSchema = z.object({ state: z.enum(['queued', 'running', 'completed', 'failed']), result: githubJobResult.nullable() });
export type GitHubInventory = { enabled: boolean; status: 'unchecked' | 'ready' | 'unavailable'; catalog: GitHubRepository[]; granted: number[] };

export function GitHubRepositories({ connection }: { connection?: GitHubInventory }) {
  const t = useTranslations();
  const router = useRouter();
  const [id, setId] = useState('');
  const [branch, setBranch] = useState('');
  const [revision, setRevision] = useState('');
  const [branches, setBranches] = useState<GitHubJobResult['branches']>([]);
  const [revisions, setRevisions] = useState<string[]>([]);
  const [checks, setChecks] = useState<GitHubJobResult['checks']>();
  const [busy, setBusy] = useState(false);
  const [resultMessage, setResultMessage] = useState<'pinned' | 'saved' | 'done'>();
  const [error, setError] = useState<ApiError>();
  const selected = connection?.catalog.find((repo) => String(repo.id) === id);
  const granted = selected && !!connection?.granted.includes(selected.id);
  const path = '/api/coding/github';

  function reset(next: string) {
    setId(next); setBranch(''); setRevision(''); setBranches([]); setRevisions([]); setChecks(undefined); setResultMessage(undefined);
  }

  async function send(input: GitHubRequest) {
    if (busy) return;
    setBusy(true); setError(undefined); setResultMessage(undefined);
    try {
      const accepted = await post(path, input, receipt);
      if ('error' in accepted) { setError(accepted.error); return; }
      if ('saved' in accepted.data) { setResultMessage('saved'); router.refresh(); return; }
      for (let attempt = 0; attempt < 90; attempt++) {
        await new Promise((resolve) => window.setTimeout(resolve, 800));
        const response = await fetch(`${path}?job=${accepted.data.id}`, { cache: 'no-store', signal: AbortSignal.timeout(6000) });
        if (!response.ok) break;
        const job = jobSchema.parse(await response.json());
        if (job.state === 'failed') { setError('providerUnavailable'); router.refresh(); return; }
        if (job.state !== 'completed') continue;
        if (job.result?.branches) { setBranches(job.result.branches); setBranch(''); setRevisions([]); setRevision(''); }
        if (job.result?.revisions) { setRevisions(job.result.revisions); setRevision(''); }
        if (job.result?.checks) setChecks(job.result.checks);
        setResultMessage(job.result?.repositoryId ? 'pinned' : 'done');
        router.refresh();
        return;
      }
      setError('providerUnavailable');
    } catch { setError('unexpected'); }
    finally { setBusy(false); }
  }

  return <Card className="min-w-0 lg:col-span-2"><CardHeader><CardTitle>{t('Repository.github')}</CardTitle></CardHeader><CardContent className="grid min-w-0 gap-4" aria-busy={busy}>
    {!connection?.enabled ? <p className="text-sm text-muted-foreground">{t('Repository.notConnected')}</p> : <>
      <p className="text-sm text-muted-foreground">{t(`Repository.connection.${connection.status}`)}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={() => void send({ action: 'refresh' })}>{t('Repository.refresh')}</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => void send({ action: 'disconnect' })}>{t('Repository.disconnect')}</Button>
      </div>
      {!!connection.catalog.length && <div className="grid min-w-0 gap-2"><Label htmlFor="github-repository">{t('Repository.repository')}</Label>
        <SearchChoice id="github-repository" value={id} onChange={(value) => { if (!busy) reset(value); }} items={connection.catalog.map((repo) => ({ value: String(repo.id), label: `${repo.owner}/${repo.name}` }))} />
        {selected && <div className="flex flex-wrap gap-2"><Button type="button" disabled={busy} variant="outline" onClick={() => void send({ action: 'grant', repositoryId: selected.id, allowed: !granted })}>{t(granted ? 'Repository.revoke' : 'Repository.grant')}</Button>
          {granted && <Button type="button" disabled={busy} variant="outline" onClick={() => void send({ action: 'branches', repositoryId: selected.id })}>{t('Repository.loadBranches')}</Button>}</div>}
      </div>}
      {granted && selected && !!branches?.length && <div className="grid min-w-0 gap-2"><Label htmlFor="github-branch">{t('Repository.branch')}</Label>
        <SearchChoice id="github-branch" value={branch} onChange={(value) => { if (!busy) { setBranch(value); setRevision(''); setRevisions([]); setChecks(undefined); } }} items={branches.map(({ branch: name }) => ({ value: name, label: name }))} />
        <Button className="w-fit" type="button" disabled={busy || !branch} variant="outline" onClick={() => void send({ action: 'commits', repositoryId: selected.id, branch })}>{t('Repository.loadCommits')}</Button>
      </div>}
      {granted && selected && !!revisions.length && <div className="grid min-w-0 gap-2"><Label htmlFor="github-revision">{t('Repository.revision')}</Label>
        <SearchChoice id="github-revision" value={revision} onChange={(value) => { if (!busy) { setRevision(value); setChecks(undefined); } }} items={revisions.map((value) => ({ value, label: value }))} />
        <div className="flex flex-wrap gap-2"><Button type="button" disabled={busy || !revision} onClick={() => void send({ action: 'pin', repositoryId: selected.id, branch, revision })}>{t('Repository.pin')}</Button>
          <Button type="button" variant="outline" disabled={busy || !revision} onClick={() => void send({ action: 'checks', repositoryId: selected.id, revision })}>{t('Repository.readChecks')}</Button></div>
      </div>}
    </>}
    {checks && <div className="grid gap-1 text-sm"><p className="text-muted-foreground">{t('Repository.reportedChecks')}</p>
      {checks.length ? <ul className="grid gap-1">{checks.map((check) => <li key={check.id} className="[overflow-wrap:anywhere]">{check.name} · {check.conclusion ?? check.status} {check.appId != null && `· GitHub App ${check.appId}`}</li>)}</ul> : <p>{t('Repository.noChecks')}</p>}</div>}
    {busy && <p role="status" className="text-sm">{t('Repository.working')}</p>}
    {resultMessage && <p role="status" className="text-sm">{t(`Repository.result.${resultMessage}`)}</p>}
    {error && <p role="alert" className="text-sm text-danger">{t(`Errors.${error}`)}</p>}
  </CardContent></Card>;
}
