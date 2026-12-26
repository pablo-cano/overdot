'use client';
import { ActionDialog } from '@/components/ui/action-dialog';

import {
  type Locale,
  type Submission,
  type Recipe,
  type Release,
  type StoreAction,
  recipeSchema,
  resourceIdSchema,
} from '@overdot/core';
import {
  ArrowUpRight,
  Bot,
  PackageOpen,
  Download,
  Globe,
  LockKeyhole,
  Plug,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useRef, useState } from 'react';
import { fetchOfficialCatalog, officialStore, recipeBytes } from '@/lib/official-store';
import { post } from '@/lib/http-client';
import { AgentAvatar } from './agent-avatar';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Choice } from './ui/choice';
import { Input, Label, Textarea } from './ui/fields';

const categories = ['agent', 'skill', 'mcp', 'pack'] as const;
const icons = { agent: Bot, skill: Sparkles, mcp: Plug, pack: PackageOpen };
const category = (recipe: Recipe) => (recipe.kind === 'local' || recipe.kind === 'reference' ? 'mcp' : recipe.kind);
type Draft = { recipe?: Recipe; imported?: boolean; previous?: { series: string; revision: number } };

import { Publication, ListingInfo } from './store-review';
import { RecipeSummary as Description } from './recipe-summary';

export function Storefront({
  releases: localReleases,
  sources,
  workspace,
  manage,
  reviewer = false,
  submissions = [],
  selected,
}: {
  reviewer?: boolean;
  submissions?: Submission[];
  selected?: string;
  releases: Release[];
  sources: Recipe[];
  workspace: string;
  manage: boolean;
}) {
  const t = useTranslations(),
    router = useRouter();
  const e = useTranslations('Exchange');
  const o = useTranslations('OfficialStore');
  const locale = useLocale() as Locale;
  const [remote, setRemote] = useState<Release[]>();
  const releases = remote ?? localReleases;
  const official = !!remote;
  const target = localReleases.find((r) => r.series === selected && !r.created);
  const [kind, select] = useState<(typeof categories)[number] | 'all'>(
    target ? category(target.recipe) : 'agent',
  );
  const [confirm, ask] = useState<Release | undefined>(manage ? target : undefined);
  const [withdraw, revoke] = useState<Release>();
  const [details, inspect] = useState<Release>();
  const keys = official ? (['all', ...categories] as const) : categories;
  const [origin, filter] = useState('showAll');
  const [search, query] = useState('');
  const [versions, choose] = useState<Record<string, number>>({});
  const [draft, setDraft] = useState<Draft>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; link?: string; error?: boolean }>();
  const receipt = useRef<{ key: string; id: string }>(null);

  async function switchStore() {
    if (busy) return;
    setMessage(undefined);
    if (!remote) {
      setBusy(true);
      try {
        setRemote(await fetchOfficialCatalog(locale));
      } catch {
        setMessage({ text: o('offline'), error: true });
        return;
      } finally {
        setBusy(false);
      }
    } else {
      setRemote(undefined);
    }
    choose({});
    filter('showAll');
    query('');
    select(remote ? 'agent' : 'all');
  }
  function importRecipe(recipe: Recipe) {
    select(category(recipe));
    inspect(undefined);
    start({ recipe, imported: true });
  }
  const availableSkills = sources.filter(x => x.kind === 'skill');
  const entries: Recipe[] = kind === 'pack'
    ? sources.filter(x => x.kind === 'agent').map(agent => ({ ...agent, kind: 'pack', skills: [] }))
    : sources.filter(x => category(x) === kind);
  const histories = useMemo(() => {
    const groups = new Map<string, Release[]>();
    for (const row of releases) {
      const group = groups.get(row.series);
      if (group) group.push(row);
      else groups.set(row.series, [row]);
    }
    return groups;
  }, [releases]);
  const latest = Array.from(histories.values(), group => group[0]!);
  const needle = search.trim().toLowerCase();
  const visible = latest.filter(
    (r) =>
      (kind === 'all' || category(r.recipe) === kind) &&
      (origin === 'showAll' || origin === (r.created ? 'private' : r.listing ? 'community' : 'curated')) &&
      [
        r.recipe.name,
        r.listing?.author,
        r.listing?.summary,
        'description' in r.recipe ? r.recipe.description : undefined,
      ].some((v) => v?.toLowerCase().includes(needle)),
  );
  function start(value: Draft) {
    setDraft(value);
    setMessage(undefined);
  }
  async function send(action: StoreAction) {
    setBusy(true);
    setMessage(undefined);
    const result = await post('/api/store', action, resourceIdSchema);
    setBusy(false);
    if ('error' in result) {
      setMessage({ text: t(`Errors.${result.error}`), error: true });
      return;
    }
    receipt.current = null;
    ask(undefined);
    revoke(undefined);
    if (selected) window.history.replaceState(null, '', '/workspace/store');
    setDraft(undefined);
    if (action.action === 'install') {
      const id = result.data.id;
      setMessage({
        text: t(kind === 'pack' ? 'Hub.installedPack' : kind === 'agent' ? 'Hub.installedAgent' : kind === 'skill' ? 'Hub.installedSkill' : 'Hub.installedMcp'),
        link:
          kind === 'agent' || kind === 'pack'
            ? '/workspace/agents/' + id
            : kind === 'skill'
              ? '/workspace/agents'
              : '/workspace/integrations',
      });
    } else {
      setMessage({ text: t(action.action === 'publish' ? 'Hub.published' : 'Hub.withdrawn') });
      setRemote(undefined);
      choose({});
      filter('private');
      query('');
    }
    router.refresh();
  }
  function install(r: Release) {
    const key = r.series + ':' + r.revision;
    if (receipt.current?.key !== key) receipt.current = { key, id: crypto.randomUUID() };
    void send({ action: 'install', series: r.series, revision: r.revision, requestId: receipt.current.id });
  }
  async function read(file?: File) {
    if (!file) return;
    try {
      if (file.size > recipeBytes) throw new Error();
      const recipe = recipeSchema.parse(JSON.parse(await file.text()));
      importRecipe(recipe);
    } catch {
      setMessage({ text: t('Hub.invalidImport'), error: true });
    }
  }
  const editing = draft?.recipe;
  const close = () => {
    ask(undefined);
    revoke(undefined);
    inspect(undefined);
    setMessage(undefined);
    if (selected) window.history.replaceState(null, '', '/workspace/store');
  };
  return (
    <div
      className="mx-auto grid min-w-0 max-w-260 gap-6 px-5 py-8 sm:px-8"
    >
        <header className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-3xl font-semibold tracking-tight">{t('Hub.store')}</h1>
            <Badge variant="outline">
              <LockKeyhole />
              {workspace}
            </Badge>
          </div>
          <p className="text-sm leading-6 text-muted-foreground">{remote ? o('intro') : t('Hub.storeIntro')}</p>
          <div className="flex flex-wrap items-center gap-4 text-sm font-medium">
            <Button disabled={busy} aria-busy={busy} onClick={() => void switchStore()} variant={remote ? 'default' : 'outline'}>
              {remote ? <LockKeyhole /> : <Globe />}{remote ? o('back') : o('connect')}
            </Button>
            <a href={officialStore} rel="noreferrer" target="_blank" className="inline-flex items-center gap-1.5 hover:underline">
              overdot.dev <ArrowUpRight className="size-4" />
            </a>
            <Link href="/docs/store" className="inline-flex items-center gap-1.5 hover:underline">
              {e('rules')}
            </Link>
            {reviewer && (
              <Link href="/workspace/store/review" className="inline-flex items-center gap-1.5 hover:underline">
                <ShieldCheck className="size-4" />
                {e('reviews')}
              </Link>
            )}
          </div>
        </header>
      {selected && !target && <p role="status">{e('unavailable')}</p>}
      <div className="flex flex-wrap gap-1 border-b pb-3">
        {keys.map((key) => {
          const Icon = key === 'all' ? Globe : icons[key];
          return (
            <Button
              key={key}
              disabled={busy}
              aria-pressed={kind === key}
              variant={kind === key ? 'default' : 'ghost'}
              onClick={() => {
                select(key);
                setDraft(undefined);
                query('');
                setMessage(undefined);
              }}
            >
              <Icon />
              {key === 'all' ? e('all') : t(`Hub.${key}Kind`)}
            </Button>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-44 flex-1">
          <Search className="absolute start-3 top-2.5 size-4 text-muted-foreground" />
          <Input
            className="ps-9"
            type="search"
            aria-label={t('Hub.storeSearch')}
            placeholder={t('Hub.storeSearch')}
            value={search}
            onChange={(e) => query(e.target.value)}
          />
        </div>
        {!official && <div className="min-w-40">
          <label className="sr-only" htmlFor="store-channel">
            {t('Hub.recipe')}
          </label>
          <Choice
            id="store-channel"
            value={origin}
            onChange={filter}
            items={(['showAll', 'private', 'curated', 'community'] as const)
              .map((value) => ({ value, label: value === 'community' ? e('community') : t(`Hub.${value}`) }))}
          />
        </div>}
        {manage && !official && <>
          <label className="relative flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm focus-within:ring">
            <Upload className="size-4" />
            {t('Hub.upload')}
            <input className="sr-only" type="file" accept=".json" disabled={busy}
              onChange={(event) => {
                void read(event.target.files?.[0]);
                event.target.value = '';
              }} />
          </label>
          <Button variant="outline" disabled={busy} onClick={() => start({ recipe: entries[0] })}>
            <Plus />
            {t('Hub.publish')}
          </Button>
        </>}
      </div>
      {!manage && <p className="text-sm text-muted-foreground">{t('Hub.noPublish')}</p>}
      {message && !confirm && !withdraw && !draft && (
        <div role={message.error ? 'alert' : 'status'} className="rounded-xl border bg-sidebar p-4 text-sm">
          {message.text}{' '}
          {message.link && (
            <Link className="font-semibold underline" href={message.link}>
              {t('Hub.open')} ↗
            </Link>
          )}
        </div>
      )}
      {manage && (confirm || withdraw) && (
        <ActionDialog
          external
          open
          label={e(confirm ? 'confirmTitle' : 'withdrawTitle')}
          onOpenChange={(v) => {
            if (!v) close();
          }}
          busy={busy}
        >
          <div className="grid gap-4 text-sm">
            {confirm && (
              <>
                <h2 className="text-lg font-semibold [overflow-wrap:anywhere]">
                  {confirm.recipe.name} · v{confirm.revision}
                </h2>
                {confirm.listing && <ListingInfo listing={confirm.listing} />}
                <div className="rounded-xl bg-sidebar p-4">
                  <Description recipe={confirm.recipe} full />
                </div>
                <p>{e('destination', { workspace })}</p>
                <p>{e(`install.${category(confirm.recipe)}`)}</p>
                {!!confirm.installed && (
                  <p className="rounded-xl border p-3">{e('duplicate', { count: confirm.installed })}</p>
                )}
              </>
            )}
            {withdraw && (
              <p>
                {withdraw.recipe.name} · {t('Hub.withdrawConfirm')}
              </p>
            )}
            {message?.error && (
              <p role="alert" className="text-danger">
                {message.text}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" disabled={busy} onClick={close}>
                {t('Hub.cancel')}
              </Button>
              <Button
                disabled={busy}
                onClick={() =>
                  confirm
                    ? install(confirm)
                    : withdraw &&
                      void send({ action: 'withdraw', series: withdraw.series, revision: withdraw.revision })
                }
              >
                {e(confirm ? 'confirm' : 'confirmWithdraw')}
              </Button>
            </div>
          </div>
        </ActionDialog>
      )}
      {manage && draft && (
        <ActionDialog
          wide
          external
          open
          label={(draft.imported ? o('copy') : t(draft.previous ? 'Hub.newVersion' : 'Hub.publish')) + ' · ' + workspace}
          onOpenChange={(v) => {
            if (!v) setDraft(undefined);
          }}
          busy={busy}
        >
          <div className="grid min-w-0 gap-4">
            {message?.error && (
              <p role="alert" className="text-sm text-danger">
                {message.text}
              </p>
            )}
            <p className="text-sm leading-6 text-muted-foreground">{t('Hub.publishHint')}</p>
            {!draft.previous && !draft.imported && (
              <div className="flex flex-wrap items-end gap-3">
                <div className="grid min-w-40 flex-1 gap-2">
                  <Label htmlFor="store-source">{t('Hub.chooseSource')}</Label>
                  {entries.length ? (
                    <Choice
                      id="store-source"
                      defaultValue="0"
                      items={entries.map((item, i) => ({ value: String(i), label: item.name }))}
                      onChange={(v) => setDraft({ recipe: entries[Number(v)] })}
                    />
                  ) : (
                    <p className="text-sm">{t('Hub.emptySource')}</p>
                  )}
                </div>
              </div>
            )}
            {editing && (
              <>
                <Label>
                  {t('Hub.templateName')}
                  <Input
                    className="mt-1"
                    maxLength={60}
                    value={editing.name}
                    onChange={(e) => setDraft({ ...draft, recipe: { ...editing, name: e.target.value } })}
                  />
                </Label>
                {(editing.kind === 'agent' || editing.kind === 'pack') && (
                  <Label>
                    {t('Hub.description')}
                    <Input
                      className="mt-1"
                      maxLength={300}
                      value={editing.description}
                      onChange={(e) => setDraft({ ...draft, recipe: { ...editing, description: e.target.value } })}
                    />
                  </Label>
                )}
                {'instructions' in editing ? (
                  <Label>
                    {t('Hub.instructions')}
                    <Textarea
                      className="mt-1 min-h-32"
                      maxLength={kind === 'skill' ? 2000 : 3000}
                      value={editing.instructions}
                      onChange={(e) => setDraft({ ...draft, recipe: { ...editing, instructions: e.target.value } })}
                    />
                  </Label>
                ) : (
                  <Description recipe={editing} full />
                )}
                {editing.kind === 'pack' && (
                  <fieldset className="grid min-w-0 gap-3">
                    <legend className="mb-2 text-sm font-medium">{t('Hub.chooseSkills')}</legend>
                    {editing.skills.map((skill, i) => (
                      <div key={i} className="grid gap-2 rounded-xl border p-3">
                        <Label>{t('Hub.templateName')}
                          <Input maxLength={60} value={skill.name} onChange={event => setDraft({ ...draft,
                            recipe: { ...editing, skills: editing.skills.map((v, j) => i === j ? { ...v, name: event.target.value } : v) } })} />
                        </Label>
                        <Label>{t('Hub.instructions')}
                          <Textarea maxLength={2000} value={skill.instructions} onChange={event => setDraft({ ...draft,
                            recipe: { ...editing, skills: editing.skills.map((v, j) => i === j ? { ...v, instructions: event.target.value } : v) } })} />
                        </Label>
                        <Button variant="outline" type="button" onClick={() => setDraft({ ...draft,
                          recipe: { ...editing, skills: editing.skills.filter((_, j) => i !== j) } })}>{t('Hub.removeSkill')}</Button>
                      </div>
                    ))}
                    {editing.skills.length < 3 && (
                      <div className="flex min-w-0 flex-wrap gap-2">
                        {availableSkills.map(({ name, instructions }, index) => (
                          <Button key={index} type="button" size="sm" variant="outline" className="h-auto min-h-9 max-w-full whitespace-normal [overflow-wrap:anywhere]"
                            disabled={editing.skills.some(s => s.name === name)}
                            onClick={() => setDraft({ ...draft, recipe: { ...editing, skills: [...editing.skills, { name, instructions }] } })}>
                            <Plus />{name}
                          </Button>
                        ))}
                        {!availableSkills.length && <p className="text-sm">{t('Hub.emptySource')}</p>}
                      </div>
                    )}
                  </fieldset>
                )}
                {editing.kind === 'mcp' && editing.profile === 'open-meteo' && (
                  <div className="grid grid-cols-2 gap-3">
                    {(['latitude', 'longitude'] as const).map((field) => (
                      <Label key={field}>
                        {t(`Hub.${field}`)}
                        <Input
                          type="number"
                          step="any"
                          value={editing[field]}
                          onChange={(e) =>
                            setDraft({ ...draft, recipe: { ...editing, [field]: Number(e.target.value) } })
                          }
                        />
                      </Label>
                    ))}
                  </div>
                )}
              </>
            )}
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" disabled={busy} onClick={() => setDraft(undefined)}>
                {t('Hub.cancel')}
              </Button>
              {editing && (
                <Button
                  disabled={busy || !recipeSchema.safeParse(editing).success}
                  onClick={() => void send({ action: 'publish', recipe: editing, previous: draft.previous })}
                >
                  {draft.imported ? o('save') : t('Hub.review')}
                </Button>
              )}
            </div>
          </div>
        </ActionDialog>
      )}
      <div
        className={
          'grid min-w-0 items-stretch gap-4 sm:grid-cols-2 min-[1460px]:grid-cols-3'
        }
      >
        {visible.map((last) => {
          const history = histories.get(last.series)!;
          const row = history.find((x) => x.revision === versions[last.series]) ?? last;
          const item = row.recipe,
            Icon = icons[category(item)];
          const download = {
            href: 'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(item, null, 2)),
            download: `overdot-${category(item)}${official ? '-' + row.series.slice(-6) : ''}-v${row.revision}.json`,
          };
          return (
            <article className="flex min-w-0 flex-col gap-4 rounded-2xl border bg-card p-5 shadow-xs" key={row.series}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                {item.kind === 'agent' ? (
                  <AgentAvatar agentId={row.series} appearance={item.appearance} className={official ? 'size-16 bg-transparent' : 'size-12 bg-transparent'} />
                ) : (
                  <span className="rounded-xl bg-sidebar p-3">
                    <Icon className="size-6" />
                  </span>
                )}
                <Badge variant="outline">
                  {row.listing ? e('community') : t(row.created ? 'Hub.private' : 'Hub.curated')}
                </Badge>
              </div>
              <div>
                <h2 className="mb-1 text-lg font-semibold tracking-tight [overflow-wrap:anywhere]">{item.name}</h2>
                {row.listing ? (
                  <p className="text-sm leading-6 text-muted-foreground [overflow-wrap:anywhere]">
                    {row.listing.summary}
                  </p>
                ) : (
                  <Description recipe={item} />
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span>{t('Hub.version', { version: row.revision })}</span>
                {row.listing && (
                  <span className="[overflow-wrap:anywhere]">{e('by', { name: row.listing.author })}</span>
                )}
                {!!row.installed && <span>· {t('Hub.installed', { count: row.installed })}</span>}
              </div>
              {details?.series === row.series && (
                <ActionDialog
                  external
                  open
                  label={item.name}
                  onOpenChange={(v) => {
                    if (!v) inspect(undefined);
                  }}
                >
                  <div className="grid min-w-0 gap-3">
                    {row.listing && <ListingInfo listing={row.listing} />}
                    {history.length > 1 && (
                      <div className="grid gap-1">
                        <Label htmlFor={row.series}>{t('Hub.changeVersion')}</Label>
                        <Choice
                          id={row.series}
                          value={String(row.revision)}
                          onChange={(v) => choose({ ...versions, [row.series]: Number(v) })}
                          items={history.map((x) => ({
                            value: String(x.revision),
                            label: t('Hub.version', { version: x.revision }),
                          }))}
                        />
                      </div>
                    )}
                    <Description recipe={item} full />
                    <a
                      className="inline-flex items-center gap-2 text-sm underline"
                      {...download}
                    >
                      <Download className="size-4" />
                      {t('Hub.download')}
                    </a>
                    <p className="text-xs text-muted-foreground">{official ? o('fileSteps') : t('Hub.exportHint')}</p>
                    {manage && (
                      <Button
                        disabled={busy}
                        onClick={() => {
                          if (remote) return importRecipe(item);
                          inspect(undefined);
                          setMessage(undefined);
                          ask(row);
                        }}
                      >
                        <Download />
                        {remote ? o('copy') : t('Hub.install')}
                      </Button>
                    )}
                    {manage && row.created && (
                      <div className="grid gap-2">
                        <p className="text-xs text-muted-foreground">{t('Hub.versionHint')}</p>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            inspect(undefined);
                            start({ recipe: item, previous: { series: last.series, revision: last.revision } });
                          }}
                        >
                          {t('Hub.newVersion')}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-danger"
                          disabled={busy}
                          onClick={() => {
                            inspect(undefined);
                            revoke(last);
                            setMessage(undefined);
                          }}
                        >
                          {t('Hub.withdraw')}
                        </Button>
                      </div>
                    )}
                  </div>
                </ActionDialog>
              )}
              <div className="mt-auto flex flex-wrap items-center gap-2 border-t pt-4">
                <Button variant="outline" className="flex-1" onClick={() => inspect(row)}>
                  {t('Hub.details')}
                </Button>
                {manage && (
                  <Button
                    className="flex-1"
                    disabled={busy}
                    onClick={() => {
                      if (remote) return importRecipe(item);
                      setMessage(undefined);
                      ask(row);
                    }}
                  >
                    <Download />
                    {remote ? o('copy') : t('Hub.install')}
                  </Button>
                )}
              </div>
              {manage && row.created && (
                <Publication
                  key={row.revision}
                  row={row}
                  latest={last.revision === row.revision}
                  status={submissions.find((s) => s.series === row.series && s.revision === row.revision)}
                  otherPending={submissions.some((s) => s.series === row.series && s.state === 'pending')}
                />
              )}
            </article>
          );
        })}
        {!visible.length && <p className="text-sm text-muted-foreground">{t('Hub.emptyStore')}</p>}
      </div>
    </div>
  );
}
