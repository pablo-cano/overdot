'use client';

import { conversationMatchesSchema, conversationSearchSchema } from '@overdot/core';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { type FormEvent, type Ref, useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/fields';
import { post } from '@/lib/http-client';

type ThreadLink = { id: string; title: string };

export function ConversationFinder({ recent, destinations, inputRef, onNavigate }: {
  recent: ThreadLink[];
  destinations?: { href: string; title: string }[];
  inputRef?: Ref<HTMLInputElement>;
  onNavigate?: () => void;
}) {
  const t = useTranslations('ConversationSearch');
  const common = useTranslations('Common');
  const locale = useLocale();
  const id = useId();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ThreadLink[]>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<'invalid' | 'forbidden' | 'unavailable'>();
  const normalized = query.trim().toLocaleLowerCase(locale);
  const match = ({ title }: { title: string }) => title.toLocaleLowerCase(locale).includes(normalized);
  const places = destinations?.filter(match) ?? [];
  const threads = results ?? (destinations ? recent.filter(match).slice(0, 8) : recent);

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const input = conversationSearchSchema.safeParse({ query });
    if (!input.success) { setError('invalid'); return; }
    setError(undefined);
    setPending(true);
    const result = await post('/api/conversations/search', input.data, conversationMatchesSchema);
    if ('error' in result) {
      setError(result.error === 'forbidden' || result.error === 'unauthenticated' ? 'forbidden' : result.error === 'invalid' ? 'invalid' : 'unavailable');
    } else setResults(result.data);
    setPending(false);
  }

  return <>
    <form className="flex flex-wrap items-end gap-2" onSubmit={search}>
      <div className="min-w-36 flex-1 space-y-1.5"><Label htmlFor={`${id}-search`}>{t('query')}</Label>
        <Input ref={inputRef} autoComplete="off" type="search" id={`${id}-search`} value={query} onChange={(event) => { setQuery(event.target.value); setResults(undefined); setError(undefined); }}
          readOnly={pending} minLength={2} maxLength={120} />
      </div>
      <Button type="submit" disabled={pending || normalized.length < 2}>{t(pending ? 'pending' : 'search')}</Button>
      {results && <Button type="button" variant="outline" disabled={pending} onClick={() => { setResults(undefined); setError(undefined); setQuery(''); }}>{common('clearSelection')}</Button>}
    </form>
    {error && <p role="alert" className="text-sm text-destructive">{t(error === 'invalid' ? 'error' : error)}</p>}
    {places.length > 0 && <section aria-labelledby={`${id}-destinations`} className="space-y-2">
      <h2 id={`${id}-destinations`} className="text-sm font-semibold">{t('destinations')}</h2>
      <ul className="flex flex-wrap gap-1.5">{places.map(({ href, title }) => <li key={href}><Button size="sm" variant="outline" asChild><Link prefetch={false} href={href} onNavigate={onNavigate}>{title}</Link></Button></li>)}</ul>
    </section>}
    <section aria-labelledby={`${id}-results`} aria-busy={pending} className="space-y-2">
      <h2 id={`${id}-results`} className="text-sm font-semibold">{results ? t('count', { count: results.length }) : t('recent')}</h2>
      <p role="status" className="sr-only">{pending ? t('pending') : results ? t('count', { count: results.length }) : ''}</p>
      {threads.length ? <ul className="grid divide-y rounded-xl border border-border bg-card">{threads.map((thread) => <li key={thread.id} className="min-w-0">
        <Link className="block rounded-md px-4 py-3 text-sm font-medium hover:bg-accent [overflow-wrap:anywhere]" href={`/workspace/conversations/${thread.id}`} prefetch={false} dir="auto" onNavigate={onNavigate}>{thread.title}</Link>
      </li>)}</ul> : <p className="text-sm text-muted-foreground">{t(!results && normalized && destinations ? 'noRecentMatches' : 'empty')}</p>}
    </section>
  </>;
}
