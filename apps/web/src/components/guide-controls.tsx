'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowUpRight, BookOpen, Maximize2, Search, X } from 'lucide-react';
import { Button } from './ui/button';
import { chapters, guides, sections, captionKey, type Topic } from './guide-topics';

function normalize(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
}

export function GuideNavigation({ current }: { current?: Topic }) {
  const t = useTranslations('ProductDocs');
  const [query, change] = useState('');
  const words = normalize(query).trim().split(/\s+/u).filter(Boolean);
  const links = sections.map((section) => ({
    section,
    items: chapters[section].filter((topic) => {
      if (!words.length) return true;
      const keywords = [
        topic,
        t(`book.${section}`),
        ...(['title', 'summary', 'first', 'second', 'third', 'limit'] as const).map((field) =>
          t(`topic.${topic}.${field}`),
        ),
        ...guides[topic].shots.map((shot) => t(`screens.${captionKey(shot)}`)),
      ];
      const full = normalize(keywords.join(' '));
      return words.every((word) => full.includes(word));
    }),
  }));
  const count = links.reduce((total, row) => total + row.items.length, 0);
  return (
    <nav
      id="docs-list"
      aria-label={t('navigation')}
      className="order-last scroll-mt-3 grid min-w-0 content-start gap-5 border-t pt-6 lg:sticky lg:top-5 lg:order-first lg:max-h-[calc(100dvh-2.5rem)] lg:overflow-y-auto lg:overscroll-contain lg:border-0 lg:pt-0 lg:pr-3"
    >
      <div className="sticky top-0 z-10 grid gap-3 bg-background pb-1">
        <Link
          href="/docs"
          prefetch={false}
          aria-current={current ? undefined : 'page'}
          className="flex items-center gap-2 text-sm font-semibold"
        >
          <BookOpen className="size-4 shrink-0" aria-hidden="true" />
          {t('index')}
        </Link>
        <label className="flex items-center gap-2 rounded-lg border border-input bg-card px-3 focus-within:ring-2 focus-within:ring-ring">
          <Search className="size-4 shrink-0" aria-hidden="true" />
          <span className="sr-only">{t('book.search')}</span>
          <input
            type="search"
            value={query}
            onChange={(e) => change(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') change('');
            }}
            className="h-10 w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            placeholder={t('book.search')}
          />
        </label>
        <div role="status" className="text-sm text-muted-foreground empty:hidden">
          {words.length > 0 && (count ? t('book.results') + ' · ' + count : t('book.empty'))}
        </div>
      </div>
      {links.map(
        ({ section, items }) =>
          items.length > 0 && (
            <div key={section} className="grid gap-1">
              <span className="mb-1 px-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                {t(`book.${section}`)}
              </span>
              {items.map((topic) => (
                <Link
                  key={topic}
                  href={'/docs/' + topic}
                  prefetch={false}
                  aria-current={current === topic ? 'page' : undefined}
                  className="rounded-lg px-2 py-2 text-sm leading-5 hover:bg-muted aria-[current=page]:bg-muted aria-[current=page]:font-semibold"
                >
                  {t(`topic.${topic}.title`)}
                </Link>
              ))}
            </div>
          ),
      )}
    </nav>
  );
}

export function GuideImage({
  src,
  label,
  width,
  height,
  compact = false,
}: {
  src: string;
  label: string;
  width: number;
  height: number;
  compact?: boolean;
}) {
  const t = useTranslations();
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <figure className="my-4 min-w-0 overflow-hidden rounded-xl border border-border bg-card">
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
        className="group flex w-full cursor-zoom-in flex-col text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      >
        <span className="grid w-full place-items-center bg-[#f2f3f5] p-2 sm:p-4">
          <Image
            src={src}
            width={width}
            height={height}
            unoptimized
            alt=""
            className={
              'h-auto w-auto max-w-full rounded-lg bg-white object-contain shadow-sm ring-1 ring-black/10 ' +
              (compact ? 'max-h-80' : 'max-h-[36rem]')
            }
          />
        </span>
        <span className="flex w-full items-center justify-between gap-3 border-t px-3 py-2.5 text-sm sm:px-4">
          <span className="font-medium">{label}</span>
          <span className="flex shrink-0 items-center gap-2 text-muted-foreground group-hover:text-foreground">
            <span className="sr-only text-xs sm:not-sr-only">{t('ProductDocs.book.expand')}</span>
            <Maximize2 className="size-4" aria-hidden="true" />
          </span>
        </span>
      </button>
      <dialog
        aria-label={label}
        ref={dialog}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        className="fixed inset-0 m-auto max-h-[94dvh] w-fit max-w-[96vw] overflow-auto rounded-xl border bg-background text-foreground shadow-2xl backdrop:bg-black/70"
      >
        <div className="sticky top-0 flex items-center justify-between gap-3 border-b bg-background p-3">
          <strong className="min-w-0 text-sm">{label}</strong>
          <div className="flex shrink-0 items-center gap-1">
            <Button size="icon" variant="outline" asChild>
              <a href={src} target="_blank" rel="noopener noreferrer" aria-label={t('ProductDocs.book.full')}>
                <ArrowUpRight aria-hidden="true" />
              </a>
            </Button>
            <Button
              size="icon"
              variant="outline"
              aria-label={t('Common.close')}
              onClick={() => dialog.current?.close()}
            >
              <X aria-hidden="true" />
            </Button>
          </div>
        </div>
        <div className="max-w-[95vw] overflow-x-auto" role="region" aria-label={label} tabIndex={0}>
          <Image
            src={src}
            width={width}
            height={height}
            unoptimized
            alt={label}
            className="mx-auto h-auto max-w-none bg-white"
          />
        </div>
      </dialog>
    </figure>
  );
}
