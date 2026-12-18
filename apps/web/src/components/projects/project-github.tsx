'use client';

import { type ApiError, type ProjectGrant, type ProjectPin, type Provider, resourceIdSchema } from '@overdot/core';
import { ArrowUpRight, FileCode2, GitBranch, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { mutate } from '@/lib/http-client';
import { ActionDialog } from '../ui/action-dialog';
import { Button } from '../ui/button';
import { Checkbox } from '../ui/checkbox';
import { Choice } from '../ui/choice';
import { Input } from '../ui/input';

type Options = {
  projectId: string;
  manage: boolean;
  pins: ProjectPin[];
  grants: ProjectGrant[];
  agents: { id: string; name: string; provider: Provider; knowledgeAccess: boolean }[];
};
type Edit = { action: 'assign' | 'remove'; agentId: string; repositoryId: string; paths: string[] };

export function ProjectGithub({ projectId, manage, pins, grants, agents }: Options) {
  const t = useTranslations('GitAccess');
  const errors = useTranslations('Errors');
  const router = useRouter();
  const [edit, setEdit] = useState<Edit>();
  const [filter, search] = useState('');
  const [busy, wait] = useState(false);
  const [saved, notify] = useState(false);
  const [error, fail] = useState<ApiError>();
  const available = agents.filter((a) => a.knowledgeAccess && a.provider !== 'deterministic');
  const agent = agents.find((a) => a.id === edit?.agentId);
  const pin = pins.find((p) => p.id === edit?.repositoryId);
  const files = pin?.paths.filter((path) => path.toLowerCase().includes(filter.trim().toLowerCase())) ?? [];
  const canAssign = manage && pins.length > 0 && available.length > 0;

  function open(agentId: string, action: Edit['action'] = 'assign') {
    const grant = grants.find((g) => g.agentId === agentId);
    const target = pins.find((p) => p.id === grant?.repositoryId);
    setEdit({
      action,
      agentId,
      repositoryId: target?.id ?? pins[0]?.id ?? '',
      paths: target && grant ? grant.paths.filter((path) => target.paths.includes(path)) : [],
    });
    search('');
    fail(undefined);
    notify(false);
  }

  async function save() {
    if (!edit || busy || !agent) return;
    wait(true);
    fail(undefined);
    const previous = grants.find((g) => g.agentId === agent.id)?.previous ?? null;
    const body =
      edit.action === 'remove'
        ? { action: edit.action, agentId: agent.id, previous }
        : { ...edit, provider: agent.provider, previous };
    const result = await mutate('PUT', `/api/projects/${projectId}/github`, body, resourceIdSchema);
    wait(false);
    if ('error' in result) {
      fail(result.error);
      return;
    }
    notify(true);
    setEdit(undefined);
    router.refresh();
  }
  return (
    <section className="space-y-5 rounded-2xl border p-4 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-md space-y-2">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <GitBranch className="size-5" aria-hidden="true" />
            {t('heading')}
          </h2>
          <p className="text-sm leading-6 text-muted-foreground">{t('intro')}</p>
        </div>
        {canAssign && (
          <Button
            onClick={() => open((available.find((a) => !grants.some((g) => g.agentId === a.id)) ?? available[0])!.id)}
          >
            {t('allow')}
          </Button>
        )}
      </header>
      {saved && (
        <p role="status" className="text-sm">
          {t('saved')}
        </p>
      )}
      {grants.map((grant) => {
        const member = agents.find((a) => a.id === grant.agentId);
        const enabled =
          member?.knowledgeAccess &&
          member.provider === grant.provider &&
          (!manage || pins.some((p) => p.id === grant.repositoryId));
        return (
          <article key={grant.previous} className="space-y-3 rounded-xl border p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">
                {member?.name} · {grant.provider}
              </h3>
              <span className="flex items-center gap-1 text-xs">
                <ShieldCheck aria-hidden="true" className="size-4" />
                {t(enabled ? 'ready' : 'inactive')}
              </span>
            </div>
            <p className="break-all">
              {grant.name} · <code title={grant.revision}>{grant.revision.slice(0, 10)}</code>
            </p>
            <ul className="space-y-1">
              {grant.paths.map((path) => (
                <li className="flex gap-2 break-all text-muted-foreground" key={path}>
                  <FileCode2 className="size-4 shrink-0" aria-hidden="true" />
                  {path}
                </li>
              ))}
            </ul>
            {manage && (
              <div className="flex flex-wrap gap-2">
                {canAssign && available.some((a) => a.id === grant.agentId) && (
                  <Button size="sm" variant="outline" onClick={() => open(grant.agentId)}>
                    {t('edit')}
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => open(grant.agentId, 'remove')}>
                  {t('revoke')}
                </Button>
              </div>
            )}
          </article>
        );
      })}
      <div className="space-y-3 rounded-xl bg-muted p-4 text-sm leading-6">
        {manage && !pins.length && <p>{t('none')}</p>}
        {manage && !available.length && <p>{t('needAgent')}</p>}
        {!manage && <p>{t('private')}</p>}
        {(grants.length > 0 || canAssign) && <p>{t('consent')}</p>}
        <div className="flex flex-wrap gap-2">
          {manage && (
            <Button asChild size="sm" variant={pins.length ? 'outline' : 'default'}>
              <Link href="/workspace/github">
                {t(pins.length ? 'pin' : 'setup')} <ArrowUpRight aria-hidden="true" />
              </Link>
            </Button>
          )}
          {!available.length && (
            <Button asChild size="sm" variant="outline">
              <a href="#team">{t('team')}</a>
            </Button>
          )}
          <Button asChild size="sm" variant="ghost">
            <Link href="/docs/github">{t('docs')}</Link>
          </Button>
        </div>
      </div>
      <ActionDialog
        external
        open={!!edit}
        onOpenChange={(show) => {
          if (!show) setEdit(undefined);
        }}
        busy={busy}
        label={t(edit?.action === 'remove' ? 'revoke' : 'allow')}
      >
        {edit && (
          <form
            className="grid min-w-0 gap-4 text-sm"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            {edit.action === 'remove' ? (
              <div className="space-y-2">
                <p className="font-medium">{agent?.name}</p>
                <p>{t('revokeHint')}</p>
              </div>
            ) : (
              <>
                <div className="grid min-w-0 gap-1.5">
                  <label htmlFor="access-agent">{t('agent')}</label>
                  <Choice
                    id="access-agent"
                    value={edit.agentId}
                    onChange={open}
                    items={available.map((a) => ({ value: a.id, label: `${a.name} · ${a.provider}` }))}
                  />
                </div>
                <div className="grid min-w-0 gap-1.5">
                  <label htmlFor="access-pin">{t('revision')}</label>
                  <Choice
                    id="access-pin"
                    value={edit.repositoryId}
                    onChange={(repositoryId) => {
                      setEdit({ ...edit, repositoryId, paths: [] });
                      search('');
                    }}
                    items={pins.map((p) => ({
                      value: p.id,
                      label: `${p.name} · ${p.branch} · ${p.revision.slice(0, 10)}`,
                    }))}
                  />
                </div>
                <fieldset className="grid min-w-0 gap-2">
                  <legend className="mb-2">{t('files')}</legend>
                  <Input
                    type="search"
                    aria-label={t('search')}
                    placeholder={t('search')}
                    value={filter}
                    onChange={(e) => search(e.target.value)}
                  />
                  <div className="max-h-48 overflow-y-auto rounded-lg border p-2">
                    {!files.length && <p>{t('nothing')}</p>}
                    {files.map((path) => (
                      <label
                        key={path}
                        className="flex min-h-9 items-center gap-2 break-all rounded-lg px-1 hover:bg-muted"
                      >
                        <Checkbox
                          checked={edit.paths.includes(path)}
                          disabled={edit.paths.length >= 4 && !edit.paths.includes(path)}
                          onCheckedChange={(checked) =>
                            setEdit({
                              ...edit,
                              paths: checked ? [...edit.paths, path] : edit.paths.filter((f) => f !== path),
                            })
                          }
                        />
                        {path}
                      </label>
                    ))}
                  </div>
                  <span className="text-xs text-muted-foreground">{t('count', { count: edit.paths.length })}</span>
                </fieldset>
                <p className="text-xs leading-5 text-muted-foreground">{t('warning')}</p>
              </>
            )}
            {error && <p role="alert">{errors(error)}</p>}
            <Button type="submit" disabled={busy || (edit.action === 'assign' && (!pin || !edit.paths.length))}>
              {t(edit.action === 'assign' ? 'save' : 'revoke')}
            </Button>
          </form>
        )}
      </ActionDialog>
    </section>
  );
}
