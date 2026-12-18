'use client';

import {
  type ApiError,
  type OrganizationAction,
  type OrganizationRole,
  type OrganizationSummary,
  resourceIdSchema,
} from '@overdot/core';
import { Logo, LogoEditor, profileLogo } from './organization-logo';
import { Plus, Pencil, ContactRound, Mail } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';
import { post } from '@/lib/http-client';
import { LocalTimestamp } from './local-timestamp';
import { ActionDialog } from './ui/action-dialog';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { SearchChoice } from './ui/choice';
import { Input, Label } from './ui/fields';

type AuditAction = 'created' | 'renamed' | 'invited' | 'accepted' | 'cancelled' | 'roleChanged' | 'removed';
type Roster = {
  organization: { id: string; name: string; role: OrganizationRole };
  members: { id: string; name: string; role: OrganizationRole }[];
  invitations: { id: string; name: string; role: 'admin' | 'member' }[];
  events: { id: string; actor: string | null; action: AuditAction; at: string }[];
};
type Invitation = { id: string; name: string; role: 'admin' | 'member'; expiresAt: string };

export function OrganizationManager({
  available,
  selected,
  timeZone,
  accountId,
  invitations,
  roster,
}: {
  available: OrganizationSummary[];
  selected?: OrganizationSummary;
  timeZone?: string;
  accountId: string;
  invitations: Invitation[];
  roster?: Roster;
}) {
  const t = useTranslations('Organizations');
  const errors = useTranslations('Errors');
  const router = useRouter();
  const uid = useId();
  const [modal, open] = useState<string>();
  const [role, setRole] = useState<'admin' | 'member'>('member');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError>();
  const [saved, setSaved] = useState(false);

  const labels = useTranslations('OrgProfile');
  const [logo, setLogo] = useState(() => profileLogo(selected));
  const picked = roster?.organization;
  const canPromote = picked?.role === 'owner';
  async function act(action: OrganizationAction) {
    setPending(true);
    setSaved(false);
    setError(undefined);
    const outcome = await post('/api/organizations', action, resourceIdSchema);
    if ('error' in outcome) setError(outcome.error);
    else {
      setSaved(true);
      open(undefined);

      if (action.action === 'create') router.replace(`/workspace/organizations?id=${outcome.data.id}`);
      router.refresh();
    }
    setPending(false);
  }

  function profile(action: 'create' | 'rename') {
    const creating = action === 'create';
    const label = creating ? t('create') : labels('edit');
    return (
      <ActionDialog
        label={label}
        primary={creating && !available.length}
        trigger={
          <>
            {creating ? <Plus aria-hidden="true" /> : <Pencil aria-hidden="true" />}
            {label}
          </>
        }
        busy={pending}
        open={modal === action}
        onOpenChange={(v) => {
          open(v ? action : undefined);
          setError(undefined);
          setLogo(profileLogo(creating ? undefined : selected));
        }}
      >
        <form
          className="grid gap-4"
          onSubmit={(event: FormEvent<HTMLFormElement>) => {
            event.preventDefault();
            const name = String(new FormData(event.currentTarget).get('name') ?? '').trim();
            if (creating) void act({ action: 'create', name, logo });
            else if (picked) void act({ action: 'rename', name, logo, organizationId: picked.id });
          }}
        >
          <Label htmlFor={`${uid}-${action}`}>{t('name')}</Label>
          <Input
            id={`${uid}-${action}`}
            name="name"
            required
            maxLength={80}
            defaultValue={creating ? '' : picked?.name}
          />
          <LogoEditor value={logo} change={setLogo} />
          {error && (
            <p role="alert" className="text-sm text-danger">
              {errors(error)}
            </p>
          )}
          <Button disabled={pending}>{creating ? t('create') : labels('save')}</Button>
        </form>
      </ActionDialog>
    );
  }
  return (
    <div className="grid min-w-0 gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {profile('create')}
        <ActionDialog
          label={labels('id')}
          trigger={
            <>
              <ContactRound aria-hidden="true" />
              {labels('id')}
            </>
          }
        >
          <p className="text-sm text-muted-foreground">{t('shareId')}</p>
          <Input
            readOnly
            value={accountId}
            className="font-mono text-xs"
            aria-label={labels('id')}
            onFocus={(e) => e.currentTarget.select()}
          />
        </ActionDialog>
      </div>
      {available.length > 1 && (
        <nav aria-label={t('heading')} className="flex flex-wrap gap-1">
          {available.map((org) => (
            <Link
              className="flex min-w-0 max-w-full items-center gap-2 rounded-full border px-3 py-1 text-sm hover:bg-muted aria-[current=page]:border-foreground aria-[current=page]:bg-muted"
              key={org.id}
              aria-current={selected?.id === org.id ? 'page' : undefined}
              href={`/workspace/organizations?id=${org.id}`}
            >
              <Logo logo={profileLogo(org)} className="size-6" />
              <span className="truncate">{org.name}</span>
            </Link>
          ))}
        </nav>
      )}
      {selected && (
        <section className="grid min-w-0 gap-4">
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-muted/65 p-4">
            <Logo logo={profileLogo(selected)} className="size-14" />
            <div className="grid min-w-0 flex-1 gap-1">
              <h2 className="text-lg font-semibold [overflow-wrap:anywhere]">{selected.name}</h2>
              <span className="text-sm text-muted-foreground">{t(`roles.${selected.role}`)}</span>
            </div>
            {picked && profile('rename')}
          </div>
          {roster && picked && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">
                  {t('members')}{' '}
                  <span className="ms-1 text-sm font-normal text-muted-foreground">{roster.members.length}</span>
                </h3>
                <ActionDialog
                  primary
                  label={t('invite')}
                  busy={pending}
                  open={modal === 'invite'}
                  onOpenChange={(v) => {
                    open(v ? 'invite' : undefined);
                    setError(undefined);
                    setRole('member');
                  }}
                >
                  <form
                    className="grid gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const accountId = String(new FormData(event.currentTarget).get('account') ?? '').trim();
                      void act({
                        action: 'invite',
                        organizationId: picked.id,
                        accountId,
                        role: canPromote ? role : 'member',
                      });
                    }}
                  >
                    <Label htmlFor={`${uid}-account`}>{t('recipientId')}</Label>
                    <Input id={`${uid}-account`} name="account" required maxLength={128} autoComplete="off" />
                    {canPromote && (
                      <>
                        <Label htmlFor={`${uid}-role`}>{t('inviteRole')}</Label>
                        <SearchChoice
                          id={`${uid}-role`}
                          value={role}
                          onChange={(value) => setRole(value === 'admin' ? 'admin' : 'member')}
                          items={(['member', 'admin'] as const).map((value) => ({ value, label: t(`roles.${value}`) }))}
                        />
                      </>
                    )}
                    <Button className="w-fit" disabled={pending}>
                      {t('invite')}
                    </Button>
                  </form>
                  {error && (
                    <p className="mt-2 text-sm text-danger" role="alert">
                      {errors(error)}
                    </p>
                  )}
                </ActionDialog>
              </div>{' '}
              <ul className="grid gap-2">
                {roster.members.map((person) => (
                  <li
                    key={person.id}
                    className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-b pb-3 text-sm"
                  >
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="grid size-8 shrink-0 place-items-center rounded-full bg-muted font-medium"
                      >
                        {person.name.slice(0, 1)}
                      </span>
                      <span className="min-w-0 [overflow-wrap:anywhere]">{person.name}</span>
                      <Badge variant="outline">{t(`roles.${person.role}`)}</Badge>
                    </div>
                    {person.id !== accountId && person.role !== 'owner' && (canPromote || person.role === 'member') && (
                      <div className="flex flex-wrap gap-2">
                        {canPromote && (
                          <Button
                            variant="outline"
                            type="button"
                            size="sm"
                            disabled={pending}
                            onClick={() =>
                              void act({
                                action: 'role',
                                organizationId: picked.id,
                                accountId: person.id,
                                role: person.role === 'admin' ? 'member' : 'admin',
                              })
                            }
                          >
                            {t(person.role === 'admin' ? 'demote' : 'promote')}
                          </Button>
                        )}

                        <ActionDialog
                          label={t('remove')}
                          open={modal === person.id}
                          busy={pending}
                          onOpenChange={(v) => {
                            open(v ? person.id : undefined);
                            setError(undefined);
                          }}
                        >
                          <p className="text-sm [overflow-wrap:anywhere]">
                            {person.name} · {picked.name}
                          </p>
                          <Button
                            variant="outline"
                            className="text-danger"
                            disabled={pending}
                            onClick={() =>
                              void act({ action: 'remove', organizationId: picked.id, accountId: person.id })
                            }
                          >
                            {t('confirmRemove')}
                          </Button>
                          {error && (
                            <p role="alert" className="text-sm text-danger">
                              {errors(error)}
                            </p>
                          )}
                        </ActionDialog>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              {roster.invitations.length > 0 && (
                <>
                  <h3 className="font-medium">{t('pending')}</h3>
                  <ul className="grid gap-2">
                    {roster.invitations.map((invite) => (
                      <li key={invite.id} className="flex min-w-0 flex-wrap items-center gap-2">
                        <span className="[overflow-wrap:anywhere]">
                          {invite.name} · {t(`roles.${invite.role}`)}
                        </span>
                        {(canPromote || invite.role !== 'admin') && (
                          <Button
                            variant="outline"
                            type="button"
                            size="sm"
                            disabled={pending}
                            onClick={() =>
                              void act({ action: 'cancel', organizationId: picked.id, invitationId: invite.id })
                            }
                          >
                            {t('revoke')}
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <div className="mt-1 grid min-w-0 gap-3">
                <h3 className="text-sm font-semibold">{t('audit')}</h3>
                <ol className="grid min-w-0 gap-3 text-sm text-muted-foreground">
                  {roster.events.map((event) => (
                    <li key={event.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                      <span className="[overflow-wrap:anywhere]">
                        {t(`events.${event.action}`)} · {event.actor ?? t('unknownActor')}
                      </span>
                      <span className="text-xs tabular-nums"><LocalTimestamp value={event.at} configuredTimeZone={timeZone} /></span>
                    </li>
                  ))}
                </ol>
              </div>
            </>
          )}
        </section>
      )}
      <section className="grid min-w-0 gap-2 border-t pt-4 text-sm">
        <h2 className="flex items-center gap-2 font-semibold">
          <Mail aria-hidden="true" className="size-4" />
          {t('received')}
        </h2>
        {invitations.length ? (
          <ul className="grid gap-2">
            {invitations.map((invite) => (
              <li key={invite.id} className="flex flex-wrap items-center justify-between gap-2">
                <p className="min-w-0 break-words">
                  {invite.name} · {t(`roles.${invite.role}`)}
                </p>
                <Button
                  type="button"
                  size="sm"
                  disabled={pending}
                  onClick={() => void act({ action: 'accept', invitationId: invite.id })}
                >
                  {t('accept')}
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{t('noInvites')}</p>
        )}
      </section>
      {error && !modal && (
        <p role="alert" className="text-sm text-danger">
          {errors(error)}
        </p>
      )}
      {saved && (
        <p role="status" className="text-sm">
          {t('saved')}
        </p>
      )}
    </div>
  );
}
