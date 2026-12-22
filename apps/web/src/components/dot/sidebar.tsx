'use client';

import { dotAppearance } from './appearance';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowLeft, Bell, History, Menu, Plus, Search, X } from 'lucide-react';
import { z } from 'zod';
import { post } from '@/lib/http-client';
import { ActivityAvatar } from '../agent-activity';
import { Button } from '../ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '../ui/sheet';
import type { AgentLink } from '../workspace-nav';
import { ChangeView, useDotView } from './view';

const wideScreen = '(min-width: 860px)';
function watchWidth(changed: () => void) {
  const media = matchMedia(wideScreen);
  media.addEventListener('change', changed);
  return () => media.removeEventListener('change', changed);
}
const isWide = () => matchMedia(wideScreen).matches;

export const decisionSchema = z.object({
  kind: z.enum(['approval', 'publication', 'flow']),
  id: z.uuid(),
  agentId: z.uuid().nullable(),
  title: z.string(),
});
type Decision = z.infer<typeof decisionSchema>;
export function decisionPath(item: Decision) {
  return (
    '/workspace/approvals' +
    (item.kind === 'flow' ? '' : '?decision=' + item.id) +
    '#' +
    item.kind +
    '-' +
    item.id
  );
}
const results = z.object({
  decisions: z.array(decisionSchema),
  items: z.array(
    z.object({ id: z.uuid(), agentId: z.uuid(), title: z.string(), preview: z.string(), at: z.string() }),
  ),
  next: z.uuid().nullish(),
});
type Thread = z.infer<typeof results>['items'][number];

function Threads({
  initialQuery,
  agents,
  history,
  select,
  close,
  hide,
}: {
  initialQuery?: string;
  agents: AgentLink[];
  history?: string;
  select: (id?: string) => void;
  close: () => void;
  hide: () => void;
}) {
  const t = useTranslations(),
    locale = useLocale(),
    path = usePathname(),
    params = useSearchParams();
  const [query, search] = useState(initialQuery ?? '');
  const [cursor, page] = useState<string>();
  const [data, show] = useState<z.infer<typeof results>>();
  const [failed, fail] = useState(false);
  const [loading, wait] = useState(true);
  const [attempt, retry] = useState(0);
  const key = query.trim();
  const grouped = !key && !history;
  const { workspace, open, current: activeAgent, revision } = useDotView();
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(
      async () => {
        wait(true);
        fail(false);
        const response = await post(
          '/api/dot/threads',
          { agentId: history, query: key || undefined, before: cursor },
          results,
          false,
          controller.signal,
        );
        if (controller.signal.aborted) return;
        wait(false);
        if ('error' in response) {
          fail(true);
          return;
        }
        show((prev) =>
          cursor && prev
            ? {
                ...response.data,
                decisions: prev.decisions,
                items: [
                  ...prev.items,
                  ...response.data.items.filter((row) => !prev.items.some((p) => p.id === row.id)),
                ],
              }
            : response.data,
        );
      },
      key ? 220 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [history, key, cursor, workspace, path, revision, attempt]);
  const rows = data?.items ?? [];
  const byId = new Map(agents.map((a) => [a.id, a]));
  const current =
    history ??
    activeAgent ??
    rows.find((row) => path.endsWith(row.id))?.agentId ??
    params.get('agent') ??
    agents[0]?.id;
  function row(agent: AgentLink, thread?: Thread) {
    const active = grouped ? current === agent.id : !!thread && path.endsWith(thread.id);
    const name = agent.name ?? 'Dot';
    const decisions = grouped ? data?.decisions.filter((item) => item.agentId === agent.id) : undefined;
    return (
      <div key={thread?.id ?? agent.id}>
        <Link
          className="dot-person"
          aria-current={active ? 'page' : undefined}
          prefetch={false}
          href={thread ? '/workspace/conversations/' + thread.id : '/workspace?agent=' + agent.id}
          onNavigate={close}
        >
          <ActivityAvatar
            agentId={agent.id}
            appearance={dotAppearance(agent.id, agent.appearance, agent.name)}
            className="size-11 shrink-0 bg-transparent"
          />
          <span className="grid min-w-0 flex-1">
            <span className="flex items-center gap-1">
              <strong className="min-w-0 flex-1 truncate font-medium" dir="auto">
                {grouped ? name : thread?.title}
              </strong>
              {thread && (
                <time dateTime={thread.at} className="text-xs text-muted-foreground">
                  {new Intl.DateTimeFormat(
                    locale,
                    new Date(thread.at).toDateString() === new Date().toDateString()
                      ? { hour: '2-digit', minute: '2-digit' }
                      : { month: 'short', day: 'numeric' },
                  ).format(new Date(thread.at))}
                </time>
              )}
            </span>
            {thread && (
              <span dir="auto" className="truncate text-sm text-muted-foreground">
                {grouped ? thread.preview : name + ' · ' + thread.preview}
              </span>
            )}
          </span>
        </Link>
        {decisions?.length ? (
          <details className="mb-1 ml-2 text-sm">
            <summary className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold text-brand-accent">
              <Bell className="size-4" />
              {t('Workspace.approvals')} · {decisions.length}
            </summary>
            {decisions.map((item) => (
              <button
                type="button"
                className="block min-h-11 w-full rounded-md p-2 text-left break-words hover:bg-accent"
                key={item.kind + item.id}
                onClick={() => {
                  close();
                  open(decisionPath(item));
                }}
              >
                {item.title}
              </button>
            ))}
          </details>
        ) : null}
      </div>
    );
  }
  return (
    <>
      <div className="flex min-h-14 items-center gap-1">
        {history ? (
          <Button
            variant="ghost"
            size="icon"
            className="size-11"
            aria-label={t('Workspace.agents')}
            onClick={() => select()}
          >
            <ArrowLeft />
          </Button>
        ) : null}
        <strong className="min-w-0 flex-1 truncate px-2 text-lg font-semibold tracking-tight">
          {history ? (byId.get(history)?.name ?? 'Dot') : 'overdot'}
        </strong>
        {current && (
          <Button
            asChild
            size="icon"
            variant="ghost"
            className="size-11"
            aria-label={t('Workspace.newConversation')}
          >
            <Link prefetch={false} href={'/workspace?agent=' + current} onNavigate={close}>
              <Plus />
            </Link>
          </Button>
        )}
        <Button variant="ghost" size="icon" className="size-11" aria-label={t('Common.close')} onClick={hide}>
          <X />
        </Button>
      </div>
      <label className="mx-1 mb-3 flex min-h-11 items-center gap-2 rounded-xl border bg-background px-3 text-muted-foreground focus-within:ring-2 focus-within:ring-ring">
        <Search className="size-4" aria-hidden="true" />
        <input
          type="search"
          value={query}
          className="min-w-0 flex-1 bg-transparent text-base text-foreground outline-none"
          maxLength={160}
          aria-label={t('Workspace.searchConversations')}
          placeholder={t('Workspace.searchLabel')}
          onChange={(event) => {
            if (event.target.value.trim() !== key) {
              page(undefined);
              show(undefined);
              wait(true);
              fail(false);
            }
            search(event.target.value);
          }}
        />
      </label>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" aria-busy={loading}>
        {rows.map((item) => {
          const agent = byId.get(item.agentId);
          return agent ? row(agent, item) : null;
        })}
        {grouped && agents.filter((a) => !rows.some((r) => r.agentId === a.id)).map((a) => row(a))}
        {!grouped && !rows.length && data && !loading && !failed && (
          <p role="status" className="p-3 text-sm text-muted-foreground">
            {t(key ? 'Dot.noMatches' : 'Workspace.noConversations')}
          </p>
        )}
        {failed && (
          <div className="p-2">
            <p role="alert">{t('Errors.unexpected')}</p>
            <Button variant="outline" className="min-h-11" onClick={() => retry((i) => i + 1)}>
              {t('Common.retry')}
            </Button>
          </div>
        )}
        {data?.next && !failed && (
          <Button variant="ghost" className="min-h-11" disabled={loading} onClick={() => page(data.next!)}>
            {t('Dot.more')}
          </Button>
        )}
      </div>
    </>
  );
}

export function DotNavigation({
  agents,
  account,
  switcher,
  workspaceLabel,
}: {
  agents: AgentLink[];
  account: ReactNode;
  switcher: ReactNode;
  workspaceLabel: string;
}) {
  const path = usePathname();
  const t = useTranslations();
  const [history, select] = useState<string>();
  const [initialQuery, seed] = useState<string>();
  const wide = useSyncExternalStore(watchWidth, isWide, () => false);
  const { back, history: request } = useDotView();
  const trigger = useRef<HTMLButtonElement>(null);
  const chat = path.startsWith('/workspace/conversations/');
  const home = path === '/workspace';
  const [opened, set] = useState<boolean>();
  const [startInChat] = useState(chat);
  const visible = opened ?? (startInChat && wide);
  const drawer = visible && !wide;
  const dock = visible && wide;
  const rail = useRef<HTMLElement>(null);
  const focusSearch = useRef(false);
  const [navigation, reset] = useState(0);
  function close() {
    set(false);
    if (wide) trigger.current?.focus();
  }
  function open(id?: string, query?: string) {
    seed(query);
    select(id);
    focusSearch.current = true;
    reset((n) => n + 1);
    set(true);
  }
  useEffect(() => {
    if (request) open(request.id, request.query);
  }, [request]);
  useEffect(() => {
    if (!dock || !focusSearch.current) return;
    focusSearch.current = false;
    const frame = requestAnimationFrame(() => rail.current?.querySelector('input')?.focus());
    return () => cancelAnimationFrame(frame);
  }, [dock, navigation]);
  const list = (mobile: boolean) => (
    <>
      <Threads
        key={navigation}
        initialQuery={initialQuery}
        agents={agents}
        history={history}
        select={open}
        close={() => {
          if (mobile) set(false);
        }}
        hide={close}
      />
      <div className="border-t py-1">
        {switcher}
        <ChangeView close={() => set(false)} />
        <div className="flex min-h-11 items-center gap-2 px-2 text-sm">
          {account}
          <span className="truncate">{workspaceLabel}</span>
        </div>
      </div>
    </>
  );
  return (
    <>
      {dock && (
        <aside
          ref={rail}
          aria-label={t('Workspace.navigation')}
          className="dot-rail"
          onKeyDown={(event) => {
            if (
              event.key !== 'Escape' ||
              event.defaultPrevented ||
              !event.currentTarget.contains(event.target as Node)
            )
              return;
            if (event.target instanceof HTMLInputElement && event.target.value) return;
            event.preventDefault();
            close();
          }}
        >
          {list(false)}
        </aside>
      )}
      <Sheet open={drawer} onOpenChange={set}>
        <SheetContent
          side="left"
          showCloseButton={false}
          closeLabel={t('Common.close')}
          aria-describedby={undefined}
          className="flex h-dvh w-[min(94vw,340px)] flex-col gap-0 bg-sidebar px-3"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (!isWide()) trigger.current?.focus();
          }}
        >
          <SheetHeader className="sr-only">
            <SheetTitle>{t('Workspace.navigation')}</SheetTitle>
          </SheetHeader>
          {drawer && list(true)}
        </SheetContent>
      </Sheet>
      <div className="dot-bar">
        <Button
          ref={trigger}
          type="button"
          variant="ghost"
          aria-label={t(visible ? 'Dot.closeNavigation' : 'Workspace.openNavigation')}
          aria-expanded={visible}
          className="h-11 px-3"
          onClick={() => (visible ? close() : open())}
        >
          <Menu />
          {home && <span className="text-xl font-bold tracking-tighter">overdot</span>}
        </Button>
        {!chat && !home && (
          <Button asChild variant="ghost">
            <Link href={back} prefetch={false}>
              <ArrowLeft />
              {t('Dot.return')}
            </Link>
          </Button>
        )}
      </div>
    </>
  );
}

export function DotHistory({ id }: { id: string }) {
  const t = useTranslations('Dot');
  const { requestHistory } = useDotView();
  return (
    <Button variant="ghost" className="h-11 min-w-11 gap-2 px-2" onClick={() => requestHistory(id)}>
      <History />
      <span className="max-sm:sr-only">{t('history')}</span>
    </Button>
  );
}
