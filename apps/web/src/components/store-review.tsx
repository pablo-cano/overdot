'use client';
import { type ReactNode, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  type Listing,
  type Release,
  type Submission,
  type ReviewItem,
  type ReviewAction,
  listingSchema,
  publicIssue,
  resourceIdSchema,
} from '@overdot/core';
import { ArrowLeft, CheckCircle2, Globe, ShieldCheck } from 'lucide-react';
import { post } from '@/lib/http-client';
import { LocalTimestamp } from './local-timestamp';
import { ActionDialog } from './ui/action-dialog';
import { Button } from './ui/button';
import { Input, Label, Textarea } from './ui/fields';
import { Badge } from './ui/badge';

import { RecipeSummary } from './recipe-summary';

export function ListingInfo({ listing }: { listing: Listing }) {
  const t = useTranslations('Exchange');
  return (
    <div className="grid gap-1 text-sm leading-6 [overflow-wrap:anywhere]">
      <strong>{t('by', { name: listing.author })}</strong>
      <p>{listing.summary}</p>
      <span className="mt-1 font-semibold">{t('example')}</span>
      <p className="whitespace-pre-wrap">{listing.example}</p>
      {listing.privacy && (
        <p>
          {t('policyUrl')} · <bdi>{listing.privacy}</bdi>
        </p>
      )}
    </div>
  );
}

function useDecision() {
  const router = useRouter(),
    t = useTranslations();
  const [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [done, finish] = useState('');
  async function send(action: ReviewAction, onDone: () => void) {
    if (busy) return;
    wait(true);
    fail('');
    finish('');
    const response = await post('/api/store/reviews', action, resourceIdSchema);
    wait(false);
    if ('error' in response) {
      fail(t(`Errors.${response.error}`));
      return;
    }
    onDone();
    finish(t(`Exchange.sent.${action.action}`));
    router.refresh();
  }
  return {
    busy,
    error,
    done,
    send,
    clear: () => {
      fail('');
      finish('');
    },
  };
}

function Check({ children, name }: { children: ReactNode; name: string }) {
  return (
    <label className="flex items-start gap-2 text-sm leading-5">
      <input type="checkbox" className="mt-1 size-4 shrink-0 accent-primary" required name={name} />
      {children}
    </label>
  );
}

export function Publication({
  row,
  status,
  latest,
  otherPending,
}: {
  row: Release;
  status?: Submission;
  latest: boolean;
  otherPending: boolean;
}) {
  const t = useTranslations('Exchange');
  const { busy, send, error, done, clear } = useDecision();
  const [open, show] = useState(false);
  const retract = status?.state === 'pending' || status?.state === 'approved';
  const issue = publicIssue(row.recipe);
  const remote = row.recipe.kind === 'mcp' || row.recipe.kind === 'reference';
  const [invalid, setInvalid] = useState('');
  const label = t(retract ? (status.state === 'pending' ? 'cancelRequest' : 'retract') : 'submit');
  return (
    <div className="grid gap-2 border-t pt-3">
      {status && (
        <div className="grid gap-1 text-sm">
          <p className="flex items-center gap-2 font-medium">
            <Globe className="size-4" />
            {t(`state.${status.state}`)}
          </p>
          {status.note && (
            <p className="whitespace-pre-wrap text-muted-foreground [overflow-wrap:anywhere]">{status.note}</p>
          )}
        </div>
      )}
      {retract || (latest && !issue && !otherPending) ? (
        <ActionDialog
          label={label}
          open={open}
          busy={busy}
          onOpenChange={(v) => {
            show(v);
            clear();
            setInvalid('');
          }}
        >
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (retract) {
                void send({ action: 'retract', id: status.id }, () => show(false));
                return;
              }
              const data = new FormData(event.currentTarget);
              const listing = listingSchema.safeParse({
                author: data.get('author'),
                summary: data.get('summary'),
                example: data.get('example'),
                privacy: remote ? data.get('privacy') : undefined,
              });
              if (!listing.success) {
                setInvalid(t('invalid'));
                return;
              }
              const problem = publicIssue(row.recipe, listing.data);
              if (problem) {
                setInvalid(t(problem));
                return;
              }
              if (data.has('rights'))
                void send(
                  { action: 'submit', series: row.series, revision: row.revision, listing: listing.data, rights: true },
                  () => show(false),
                );
            }}
          >
            <div className="space-y-2 rounded-xl bg-sidebar p-4">
              <strong className="[overflow-wrap:anywhere]">
                {row.recipe.name} · v{row.revision}
              </strong>
              <RecipeSummary recipe={row.recipe} full />
            </div>
            {retract ? (
              <p className="text-sm">{t('retractInfo')}</p>
            ) : (
              <>
                <p className="text-sm leading-6">{t('publicInfo')}</p>
                <Label>
                  {t('author')}
                  <Input className="mt-1" name="author" required minLength={2} maxLength={60} />
                </Label>
                <Label>
                  {t('summary')}
                  <Textarea className="mt-1" name="summary" required minLength={15} maxLength={240} />
                </Label>
                <Label>
                  {t('example')}
                  <Textarea className="mt-1" name="example" required minLength={12} maxLength={600} />
                </Label>
                {remote && (
                  <Label>
                    {t('policyUrl')}
                    <Input className="mt-1" name="privacy" type="url" required maxLength={512} />
                  </Label>
                )}
                <p className="text-sm text-muted-foreground">{t('privateContact')}</p>
                <Check name="rights">{t('rights')}</Check>
              </>
            )}
            {(invalid || error) && (
              <p role="alert" className="text-sm text-danger">
                {invalid || error}
              </p>
            )}
            <Button disabled={busy}>{t(retract ? 'confirmWithdraw' : 'send')}</Button>
          </form>
        </ActionDialog>
      ) : (
        latest && (
          <p className="text-xs leading-5 text-muted-foreground">
            {t(otherPending ? 'otherPending' : (issue ?? 'unsupported'))}
          </p>
        )
      )}
      {done && (
        <p role="status" className="text-xs">
          {done}
        </p>
      )}
    </div>
  );
}

function ReviewerSettings({ reviewers }: { reviewers: { id: string; email: string }[] }) {
  const t = useTranslations('Exchange');
  const { busy, send, error, done, clear } = useDecision();
  const [active, show] = useState(false);
  return (
    <div className="space-y-2">
      <ActionDialog
        label={t('manage')}
        busy={busy}
        open={active}
        onOpenChange={(v) => {
          show(v);
          clear();
        }}
      >
        <div className="grid gap-5 text-sm">
          <p>{t('grantInfo')}</p>
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              const fields = new FormData(event.currentTarget);
              if (fields.has('confirmed'))
                void send({ action: 'grantReviewer', email: String(fields.get('email')).trim(), confirmed: true }, () =>
                  show(false),
                );
            }}
          >
            <Label>
              {t('reviewerEmail')}
              <Input className="mt-1" required type="email" name="email" maxLength={254} />
            </Label>
            <Check name="confirmed">{t('grantCheck')}</Check>
            <Button disabled={busy}>{t('grant')}</Button>
          </form>
          {error && (
            <p role="alert" className="text-danger">
              {error}
            </p>
          )}
          {reviewers.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
              <span className="[overflow-wrap:anywhere]">{r.email}</span>
              <Button
                disabled={busy}
                variant="outline"
                type="button"
                onClick={() => void send({ action: 'revokeReviewer', id: r.id }, () => show(false))}
              >
                {t('revoke')}
              </Button>
            </div>
          ))}
        </div>
      </ActionDialog>
      {done && (
        <p role="status" className="text-sm">
          {done}
        </p>
      )}
    </div>
  );
}

export function ReviewQueue({
  items,
  reviewers,
}: {
  items: ReviewItem[];
  reviewers?: { id: string; email: string }[];
}) {
  const t = useTranslations('Exchange');
  const { busy, send, error, done, clear } = useDecision();
  const [selected, select] = useState<ReviewItem>();
  const [filter, search] = useState('');
  const shown = items.filter((i) =>
    [i.recipe.name, i.listing.author, i.contact].some((text) =>
      text.toLowerCase().includes(filter.trim().toLowerCase()),
    ),
  );
  return (
    <div className="mx-auto grid max-w-220 gap-5 px-5 py-9">
      <Link href="/workspace/store" className="flex items-center gap-2 text-sm">
        <ArrowLeft className="size-4" />
        {t('back')}
      </Link>
      <h1 className="text-3xl font-semibold tracking-tight">{t('reviews')}</h1>
      <p className="text-sm text-muted-foreground">{t('reviewHint')}</p>
      {reviewers && <ReviewerSettings reviewers={reviewers} />}
      <Input
        type="search"
        aria-label={t('search')}
        placeholder={t('search')}
        value={filter}
        onChange={(e) => search(e.target.value)}
      />
      {done && (
        <p role="status" className="text-sm">
          {done}
        </p>
      )}
      {!shown.length && <p>{t('noEntries')}</p>}
      <ul className="grid divide-y">
        {shown.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
              <Badge variant="outline">{t(`state.${item.state}`)}</Badge>
              <h2 className="font-semibold">
                {item.recipe.name} · v{item.revision}
              </h2>
              <p className="text-xs text-muted-foreground">
                {item.listing.author} · <LocalTimestamp value={item.submitted} />
              </p>
            </div>
            <Button
              variant="outline"
              onClick={() => {
                clear();
                select(item);
              }}
            >
              <ShieldCheck />
              {t('inspect')}
            </Button>
          </li>
        ))}
      </ul>
      {selected && (
        <ActionDialog
          wide
          external
          open
          label={selected.recipe.name + ' · v' + selected.revision}
          busy={busy}
          onOpenChange={(v) => {
            if (!v) select(undefined);
          }}
        >
          <div className="grid gap-4">
            <ListingInfo listing={selected.listing} />
            <div className="rounded-xl bg-sidebar p-4">
              <RecipeSummary recipe={selected.recipe} full />
            </div>
            <p className="text-sm [overflow-wrap:anywhere]">
              {t('contact')} · {selected.contact} · {t(selected.verified ? 'verified' : 'unverified')}
            </p>
            {selected.state === 'pending' && !selected.independent ? (
              <p className="text-sm">{t('different')}</p>
            ) : (
              <>
                {selected.state === 'pending' && (
                  <form
                    className="grid gap-3 border-t pt-4"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void send(
                        { action: 'approve', id: selected.id, identity: true, tested: true, privacy: true },
                        () => select(undefined),
                      );
                    }}
                  >
                    <Check name="identity">{t('identity')}</Check>
                    <Check name="tested">{t('tested')}</Check>
                    <Check name="data">{t('data')}</Check>
                    <Button disabled={busy}>
                      <CheckCircle2 />
                      {t('approve')}
                    </Button>
                  </form>
                )}
                <form
                  className="grid gap-2 border-t pt-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void send(
                      {
                        action: selected.state === 'pending' ? 'return' : 'remove',
                        id: selected.id,
                        note: String(new FormData(e.currentTarget).get('note')),
                      },
                      () => select(undefined),
                    );
                  }}
                >
                  <Label>
                    {t('reason')}
                    <Textarea name="note" className="mt-1" minLength={5} maxLength={600} required />
                  </Label>
                  <Button variant="outline" disabled={busy}>
                    {t(selected.state === 'pending' ? 'return' : 'remove')}
                  </Button>
                </form>
              </>
            )}
            {error && (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            )}
          </div>
        </ActionDialog>
      )}
    </div>
  );
}
