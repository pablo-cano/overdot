'use client';
import { ActionDialog } from '@/components/ui/action-dialog';

import { type ApiError, resourceIdSchema, type TeamMember } from '@overdot/core';
import { Crown, UsersRound } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { mutate } from '@/lib/http-client';
import { AgentAvatar } from '../agent-avatar';
import type { AgentLink } from '../workspace-nav';
import { Button } from '../ui/button';
import { Checkbox } from '../ui/checkbox';
import { Input } from '../ui/fields';

export function ProjectTeam({
  projectId,
  agents,
  team,
  manage,
}: {
  projectId: string;
  agents: AgentLink[];
  team: { members: TeamMember[]; revision: number };
  manage: boolean;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [needle, filter] = useState('');
  const [members, setMembers] = useState(team.members);
  const [editing, edit] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError>();
  const label = (id: string) => agents.find((a) => a.id === id)?.name ?? t('Agents.defaultName');
  const visible = team.members.filter((m) =>
    (label(m.agentId) + ' ' + m.responsibility + ' ' + (m.coordinator ? t('Hub.lead') : ''))
      .toLowerCase()
      .includes(needle.trim().toLowerCase()),
  );
  async function save() {
    setPending(true);
    const result = await mutate(
      'PUT',
      `/api/projects/${projectId}/team`,
      { expectedRevision: team.revision, members },
      resourceIdSchema,
    );
    setPending(false);
    if ('error' in result) {
      setError(result.error);
      return;
    }
    edit(false);
    router.refresh();
  }
  return (
    <section className="min-w-0" aria-labelledby="team-name">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="team-name" className="flex items-center gap-2 font-semibold">
          <UsersRound className="size-4" />
          {t('Hub.team')} <span className="text-sm text-muted-foreground">{team.members.length}</span>
        </h2>
        {manage && (
          <ActionDialog
            wide
            label={t('Hub.manageTeam')}
            open={editing}
            busy={pending}
            onOpenChange={(v) => {
              setMembers(team.members);
              setError(undefined);
              edit(v);
            }}
          >
            <form
              className="grid gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
            >
              <p className="text-sm text-muted-foreground">{t('Hub.roleHint')}</p>
              {agents.map((a) => {
                const member = members.find((m) => m.agentId === a.id);
                return (
                  <div
                    key={a.id}
                    className="grid min-w-0 items-center gap-3 border-t pt-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)_auto]"
                  >
                    <label className="flex min-w-0 items-center gap-2 text-sm">
                      <Checkbox
                        checked={!!member}
                        onCheckedChange={(v) =>
                          setMembers(
                            v
                              ? [
                                  ...members,
                                  {
                                    agentId: a.id,
                                    responsibility: a.description.slice(0, 120),
                                    coordinator: !members.length,
                                  },
                                ]
                              : members.filter((m) => m !== member),
                          )
                        }
                      />
                      <AgentAvatar agentId={a.id} appearance={a.appearance} className="size-7 shrink-0 bg-transparent" />
                      <span className="truncate">{label(a.id)}</span>
                    </label>
                    {member && (
                      <>
                        <Input
                          required
                          maxLength={120}
                          placeholder={t('Hub.role')}
                          aria-label={t('Hub.roleFor', { name: label(a.id) })}
                          value={member.responsibility}
                          onChange={(e) =>
                            setMembers(members.map((m) => (m === member ? { ...m, responsibility: e.target.value } : m)))
                          }
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant={member.coordinator ? 'default' : 'outline'}
                          aria-pressed={member.coordinator}
                          onClick={() =>
                            setMembers(members.map((m) => ({ ...m, coordinator: m === member && !m.coordinator })))
                          }
                        >
                          <Crown />
                          {t('Hub.lead')}
                        </Button>
                      </>
                    )}
                  </div>
                );
              })}
              <div className="flex flex-wrap gap-2">
                <Button disabled={pending}>{t('Hub.saveTeam')}</Button>
                <Button type="button" variant="ghost" disabled={pending} onClick={() => edit(false)}>
                  {t('Hub.cancel')}
                </Button>
              </div>
              {error && <p role="alert">{t(`Errors.${error}`)}</p>}
            </form>
          </ActionDialog>
        )}
      </div>
      <Input
        type="search"
        className="mb-4"
        aria-label={t('Focus.teamSearch')}
        placeholder={t('Focus.teamSearch')}
        value={needle}
        onChange={(e) => filter(e.target.value)}
      />
      {visible.length ? (
        <div className="grid gap-2 sm:grid-cols-2 2xl:grid-cols-4">
          {visible.map((m) => (
            <Link
              className="flex min-w-0 items-center gap-2.5 rounded-xl border p-3 hover:bg-accent"
              href={`/workspace/agents/${m.agentId}`}
              key={m.agentId}
            >
              <AgentAvatar
                agentId={m.agentId}
                appearance={agents.find((a) => a.id === m.agentId)?.appearance}
                className="size-10 shrink-0 bg-transparent"
              />
              <div className="min-w-0 text-sm">
                <div className="flex flex-wrap items-center gap-x-2">
                  <strong className="truncate">{label(m.agentId)}</strong>
                  {m.coordinator && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium">
                      <Crown className="size-3" />
                      {t('Hub.lead')}
                    </span>
                  )}
                </div>
                <p className="text-xs leading-5 text-muted-foreground [overflow-wrap:anywhere]">{m.responsibility}</p>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{t(needle ? 'Focus.empty' : 'Hub.noTeam')}</p>
      )}
    </section>
  );
}
