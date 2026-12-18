'use client';

import type { AgentModel } from '@overdot/core';
import { Eye, MessageSquare, Search, SlidersHorizontal } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { type ComponentProps, useState } from 'react';
import { AgentAvatar } from './agent-avatar';
import { Button } from './ui/button';
import { Input, Label } from './ui/fields';

type LibraryAgent = AgentModel & { id: string; name: string | null; description: string; available: boolean; appearance?: ComponentProps<typeof AgentAvatar>['appearance'] };

export function AgentLibrary({ agents, manage }: { agents: LibraryAgent[]; manage: boolean }) {
  const t = useTranslations('Agents');
  const locale = useLocale();
  const [query, setQuery] = useState('');
  const filter = query.trim().toLocaleLowerCase(locale);
  const matched = agents.filter((agent) => `${agent.name ?? t('defaultName')} ${agent.description}`.toLocaleLowerCase(locale).includes(filter));
  return (
    <section aria-label={t('available')} className="grid min-w-0 gap-4">
      <div className="relative w-full max-w-[29rem]">
        <Label className="sr-only" htmlFor="agent-search">{t('search')}</Label>
        <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input id="agent-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('search')} className="h-11 rounded-[10px] bg-card ps-9" />
      </div>
      {matched.length === 0 ? <p role="status" className="rounded-2xl border bg-card p-5 text-sm text-muted-foreground">{t('noMatches')}</p> : (
        <ul className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,17.5rem),1fr))]">
          {matched.map((agent) => {
            const name = agent.name ?? t('defaultName');
            return <li key={agent.id} className="flex min-h-52 min-w-0 flex-col gap-4 rounded-2xl border bg-card p-5 transition-[box-shadow,border-color] hover:border-input hover:shadow-sm focus-within:border-input">
              <div className="flex min-w-0 items-center justify-between gap-2">
                <AgentAvatar agentId={agent.id} appearance={agent.appearance} className="size-14" />
                <Button asChild size="icon" variant="ghost" className="size-11"><Link href={`/workspace/agents/${agent.id}`} aria-label={t(manage ? 'editNamed' : 'viewNamed', { name })} title={t(manage ? 'edit' : 'view')}>
                  {manage ? <SlidersHorizontal aria-hidden="true" /> : <Eye aria-hidden="true" />}
                </Link></Button>
              </div>
              <div className="min-w-0 flex-1 space-y-1.5 [overflow-wrap:anywhere]">
                <h2 dir="auto" className="text-base font-semibold tracking-tight">{name}</h2>
                {agent.description && <p dir="auto" className="text-sm text-muted-foreground">{agent.description}</p>}
              </div>
              <div className="grid min-w-0 gap-2 border-t pt-3">
                <p className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                  <span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${agent.available ? 'bg-primary' : 'border border-muted-foreground'}`} />
                  {agent.available ? agent.model ?? t(agent.provider) : t('modelUnavailable')}
                </p>
                {agent.available && <Button asChild size="sm" variant="outline" className="w-full rounded-full"><Link href={`/workspace?agent=${agent.id}`} aria-label={t('chatNamed', { name })}><MessageSquare aria-hidden="true" />{t('chat')}</Link></Button>}
              </div>
            </li>;
          })}
        </ul>
      )}
    </section>
  );
}
