'use client';

import type { ApiError } from '@overdot/core';
import type { GitHubAdminAction, GitHubAppInventory, GitHubInstallationPreview, GitHubOnboardingState } from '@overdot/core/trust';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { post } from '@/lib/http-client';
import { Button } from './ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Checkbox } from './ui/checkbox';
import { SearchChoice } from './ui/choice';
import { Label } from './ui/fields';

type Overview = {
  current: { state: GitHubOnboardingState; version: number; inventory: GitHubAppInventory | null; preview: GitHubInstallationPreview | null; credentialPresent: boolean; checkedAt: string | null } | null;
  accounts: { id: string; name: string }[];
  connections: { ownerId: string; installationId: number; approved: number[]; enabled: boolean }[];
};

export function GitHubOnboarding({ overview }: { overview: Overview }) {
  const t = useTranslations('GitHubAdmin');
  const errors = useTranslations('Errors');
  const router = useRouter();
  const { current, accounts, connections } = overview;
  const [installation, setInstallation] = useState('');
  const [ownerId, setOwner] = useState('');
  const [chosen, setChosen] = useState<{ version: number; ids: number[] }>({ version: -1, ids: [] });
  const [error, setError] = useState<ApiError>();
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);
  const active = current?.state === 'queued' || current?.state === 'working';
  const app = current?.inventory?.app;
  const preview = !active && current?.state === 'ready' && String(current.preview?.installationId) === installation ? current.preview : null;
  const ids = chosen.version === current?.version ? chosen.ids : [];
  const selected = current?.inventory?.installations.find(({ id }) => String(id) === installation);

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => router.refresh(), 950);
    return () => window.clearInterval(timer);
  }, [router, active]);

  async function send(input: GitHubAdminAction) {
    setPending(true); setError(undefined); setSaved(false);
    const result = await post('/api/admin/github', input, z.object({ saved: z.literal(true) }));
    setPending(false);
    if ('error' in result) setError(result.error);
    else { setSaved(input.action === 'assign' || input.action === 'revoke'); router.refresh(); }
  }

  return <div className="grid min-w-0 gap-4">
    <Card><CardHeader><CardTitle>{t('setup')}</CardTitle></CardHeader><CardContent className="grid gap-3 text-sm">
      <ol className="grid list-decimal gap-2 pl-5"><li>{t('appStep')}</li><li>{t('installStep')}</li><li>{t('keyStep')}</li><li>{t('verifyStep')}</li></ol>
      <p className="text-muted-foreground">{t('manifest')}</p>
      <Link href="https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app" className="w-fit font-semibold underline" rel="noreferrer">{t('official')}</Link>
    </CardContent></Card>
    <Card><CardHeader><CardTitle>{t('connection')}</CardTitle></CardHeader><CardContent className="grid gap-3 text-sm">
      <p>{t(current?.credentialPresent ? 'credentialPresent' : 'credentialMissing')}</p>
      <p role="status">{t(`states.${current?.state ?? 'unchecked'}`)}</p>
      {app && <p className="font-medium [overflow-wrap:anywhere]">{app.name} · {app.slug} · {app.id}</p>}
      <Button className="w-fit" disabled={pending || active} onClick={() => void send({ action: 'test' })}>{t('test')}</Button>
      {!!current?.inventory?.installations.length && <div className="grid gap-2">
        <Label htmlFor="github-app-installation">{t('installation')}</Label>
        <SearchChoice id="github-app-installation" value={installation} onChange={setInstallation} items={current.inventory.installations.map((inst) => ({ value: String(inst.id), label: `${inst.account} · ${inst.id}${inst.selectedReadOnly ? '' : ` · ${t('scopeDenied')}`}`, disabled: !inst.selectedReadOnly }))} />
        <Button className="w-fit" variant="outline" disabled={pending || active || !selected?.selectedReadOnly} onClick={() => void send({ action: 'preview', installationId: Number(installation) })}>{t('discover')}</Button>
      </div>}
      {preview && <div className="grid gap-3">
        <fieldset className="grid gap-2"><legend className="mb-1 font-semibold">{t('repositories')}</legend>
          {preview.repositories.map((repo) => <Label key={repo.id} className="flex items-center gap-2"><Checkbox checked={ids.includes(repo.id)} disabled={pending || (ids.length >= 24 && !ids.includes(repo.id))}
            onCheckedChange={(checked) => setChosen({ version: current!.version, ids: checked ? [...ids, repo.id] : ids.filter((id) => id !== repo.id) })} />{repo.owner}/{repo.name}</Label>)}
          {!preview.repositories.length && <p className="text-muted-foreground">{t('empty')}</p>}
        </fieldset>
        <div className="grid gap-2"><Label htmlFor="github-owner">{t('account')}</Label><SearchChoice id="github-owner" value={ownerId} onChange={setOwner} items={accounts.map((owner) => ({ value: owner.id, label: `${owner.name} · ${owner.id.slice(-6)}` }))} /></div>
        <Button className="w-fit" disabled={!ownerId || !ids.length || pending} onClick={() => void send({ action: 'assign', installationId: preview.installationId, version: current!.version, ownerId, repositoryIds: ids })}>{t('assign')}</Button>
      </div>}
      {error && <p role="alert" className="text-danger">{errors(error)}</p>}
      {saved && <p role="status">{t('saved')}</p>}
      {!!connections.length && <ul className="grid gap-2 border-t border-border pt-3">{connections.map((connection) => <li key={connection.ownerId} className="flex flex-wrap items-center justify-between gap-2">
        <span>{accounts.find(({ id }) => id === connection.ownerId)?.name ?? connection.ownerId} · {connection.installationId} · {t('scope', { count: connection.approved.length })}</span>
        <Button variant="outline" size="sm" disabled={pending} onClick={() => void send({ action: 'revoke', ownerId: connection.ownerId })}>{t('revoke')}</Button>
      </li>)}</ul>}
    </CardContent></Card>
  </div>;
}
