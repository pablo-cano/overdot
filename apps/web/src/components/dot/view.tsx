'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ArrowLeftRight } from 'lucide-react';
import { z } from 'zod';
import { post } from '@/lib/http-client';
import { Button } from '../ui/button';
import type { NavigationFlags } from '../workspace-nav';

const View = createContext<{
  current?: string;
  setCurrent: (id?: string) => void;
  refreshThreads: () => void;
  revision: number;
  history?: { id?: string; query?: string };
  requestHistory: (id?: string, query?: string) => void;
  simple: boolean;
  recoverNavigation: boolean;
  community: boolean;
  personal: boolean;
  flags: NavigationFlags;
  manage: boolean;
  desktop: boolean;
  workspace: string;
  change: () => void;
  saving: boolean;
  failed: boolean;
  back: string;
  open: (path: string) => void;
} | null>(null);

export function useDotView() {
  const view = useContext(View);
  if (!view) throw Error('Missing workspace presentation');
  return view;
}

export function DotProvider({
  initial,
  community,
  personal,
  flags,
  manage,
  desktop,
  workspace,
  children,
}: {
  initial: boolean;
  community: boolean;
  personal: boolean;
  flags: NavigationFlags;
  manage: boolean;
  desktop: boolean;
  workspace: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname(),
    params = useSearchParams();
  const [current, setCurrent] = useState<string>();
  const [history, show] = useState<{ id?: string; query?: string }>();
  const [revision, update] = useState(0);
  const refreshThreads = useCallback(() => update((v) => v + 1), []);
  const [choice, choose] = useState<boolean>();
  const [failed, fail] = useState(false);
  const [recovery, recover] = useState(false);
  const [saving, save] = useState(false);
  const [back, remember] = useState('/workspace');
  const writing = useRef(false);
  const forced = params.get('view') === 'advanced';
  const simple = !forced && (choice ?? initial);
  useEffect(() => {
    if (forced) {
      choose(false);
      recover(true);
    }
  }, [forced]);

  function open(path: string) {
    if (pathname === '/workspace' || pathname.startsWith('/workspace/conversations/'))
      remember(pathname + (params.size ? '?' + params.toString() : ''));
    router.push(path);
  }
  async function change() {
    if (writing.current) return;
    const next = !simple;
    show(undefined);
    writing.current = true;
    save(true);
    fail(false);
    recover(false);
    choose(next);
    if (forced) {
      const copy = new URLSearchParams(params.toString());
      copy.delete('view');
      router.replace(pathname + (copy.size ? '?' + copy.toString() : ''), { scroll: false });
    }
    const result = await post(
      '/api/dot/view',
      { simple: next },
      z.object({ simple: z.boolean() }),
      true,
      AbortSignal.timeout(6000),
    );
    writing.current = false;
    save(false);
    if ('error' in result) fail(true);
    else router.refresh();
  }
  return (
    <View.Provider
      value={{
        current,
        setCurrent,
        history,
        requestHistory: (id, query) => show({ id, query }),
        revision,
        refreshThreads,
        simple,
        recoverNavigation: initial && !simple && (forced || failed || recovery),
        community,
        personal,
        change,
        flags,
        desktop,
        manage,
        workspace,
        saving,
        failed,
        back,
        open,
      }}
    >
      {children}
    </View.Provider>
  );
}

export function ChangeView({ close }: { close?: () => void }) {
  const t = useTranslations('Dot');
  const { simple, change, saving } = useDotView();
  const label = t(simple ? 'advanced' : 'simple');
  return (
    <Button
      type="button"
      variant="ghost"
      title={label}
      aria-label={label}
      disabled={saving}
      className="min-h-11 w-full justify-start gap-3 px-3 font-medium"
      onClick={() => {
        close?.();
        change();
      }}
    >
      <ArrowLeftRight aria-hidden="true" />
      <span className={simple ? '' : 'archive-rail-caption'}>{label}</span>
    </Button>
  );
}

export function HomeSurface({ advanced, children }: { advanced: string; children: ReactNode }) {
  const { simple } = useDotView();
  return <div className={simple ? '' : advanced}>{children}</div>;
}

export function AdvancedOnly({ children }: { children: ReactNode }) {
  return useDotView().simple ? null : children;
}
