'use client';

import { curatedModel, modelExternalId, type ApiError, type GenerationProvider, type ModelAdminAction, type ReasoningEffort } from '@overdot/core';
import type { modelControl } from '@overdot/db/workspace';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { post } from '@/lib/http-client';
import { cn } from '@/lib/utils';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Checkbox } from './ui/checkbox';
import { AccountAccess } from './account-access';
import { Choice } from './ui/choice';
import { Input, Label } from './ui/fields';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from './ui/sheet';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';

type Overview = Awaited<ReturnType<ReturnType<typeof modelControl>['overview']>>;
type Model = Overview['models'][number];
const known = (provider: GenerationProvider, id: string) => curatedModel(provider, modelExternalId(provider, id));
const filterStates = ['all', 'compatible', 'enabled', 'unreviewed'] as const;

function category(provider: GenerationProvider, id: string) {
  const model = known(provider, id);
  if (model) return model.efforts.length ? 'reasoning' : 'conversation';
  if (/embedding/u.test(id)) return 'embedding';
  if (/audio|realtime|whisper|transcri|tts/u.test(id)) return 'audio';
  if (/image|dall-e/u.test(id)) return 'image';
  return 'other';
}

function ModelSheet({ target, entry, isDefault, disabled, save }: { target: GenerationProvider; entry: Model; isDefault: boolean; disabled: boolean; save: (action: ModelAdminAction) => Promise<boolean> }) {
  const t = useTranslations();
  const model = known(target, entry.id);
  const displayId = modelExternalId(target, entry.id);
  const [open, setOpen] = useState(false);
  const [enabled, setEnabled] = useState(entry.enabled);
  const [efforts, setEfforts] = useState(entry.efforts);
  const [defaultModel, setDefaultModel] = useState(isDefault);
  if (!model) return null;
  function toggle(effort: ReasoningEffort, checked: boolean) {
    setEfforts((prior) => checked ? [...prior.filter((value) => value !== effort), effort] : prior.filter((value) => value !== effort));
  }
  return (
    <Sheet open={open} onOpenChange={(next) => {
      if (next) {
        setEnabled(entry.enabled);
        setDefaultModel(isDefault);
        setEfforts(entry.efforts);
      }
      setOpen(next);
    }}>
      <SheetTrigger asChild><Button type="button" size="sm" variant="outline" aria-label={t('Admin.manageModel', { model: displayId })}>{t('Admin.manage')}</Button></SheetTrigger>
      <SheetContent className="w-[min(100%,26rem)] overflow-y-auto pb-5 sm:max-w-104" closeLabel={t('Common.close')}>
        <SheetHeader><SheetTitle>{displayId}</SheetTitle><SheetDescription>{t('Admin.modelPolicy')}</SheetDescription></SheetHeader>
        <div className="grid content-start gap-4 px-4">
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={enabled} disabled={!entry.discovered && !enabled} onCheckedChange={(checked) => { setEnabled(checked === true); if (!checked) setDefaultModel(false); }} />{t('Admin.enable')}</label>
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={defaultModel} disabled={!enabled} onCheckedChange={(checked) => setDefaultModel(checked === true)} />{t('Admin.defaultModel')}</label>
          {model.efforts.length > 0 && <fieldset className="grid gap-3 border-t border-border pt-3">
            <legend className="text-sm font-semibold">{t('Admin.allowedEfforts')}</legend>
            {model.efforts.map((effort) => <label key={effort} className="flex items-center gap-2 text-sm"><Checkbox checked={efforts.includes(effort)} onCheckedChange={(checked) => toggle(effort, checked === true)} />{t(`Models.effort.${effort}`)}</label>)}
          </fieldset>}
          <Button type="button" disabled={disabled} onClick={async () => { if (await save({ action: 'model', id: entry.id, enabled, efforts, isDefault: defaultModel })) setOpen(false); }}>{t('Admin.save')}</Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function ModelAdministration({ overview, target, endpoint = '/api/admin/models', embedded = false }: {
  overview: Overview; target: GenerationProvider; endpoint?: string; embedded?: boolean;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState<ApiError | 'saved'>();
  const { provider, models, accounts, grants, events } = overview;
  const refreshing = !!provider && provider.requested !== provider.processed;
  useEffect(() => {
    if (!refreshing) return;
    const timer = setInterval(() => router.refresh(), 1000);
    return () => clearInterval(timer);
  }, [router, refreshing]);

  async function save(action: ModelAdminAction) {
    setPending(true); setStatus(undefined);
    const result = await post(endpoint, { ...action, providerId: target }, z.object({ saved: z.literal(true) }));
    setPending(false);
    if ('error' in result) { setStatus(result.error); return false; }
    setStatus('saved'); router.refresh(); return true;
  }

  if (!provider) return null;
  const visible = models.filter((entry) => entry.id.toLowerCase().includes(search.trim().toLowerCase()) && (
    filter === 'all' || (filter === 'enabled' && entry.enabled) || (filter === 'compatible' && known(target, entry.id)) || (filter === 'unreviewed' && !known(target, entry.id))
  ));
  const modelLabel = t(target === 'openai' ? 'Models.model' : 'Models.providerModel');
  const surface = embedded ? 'gap-3 rounded-none border-0 bg-transparent py-0 shadow-none' : undefined;
  const padding = embedded ? 'px-0' : undefined;
  return (
    <Tabs defaultValue="provider" className="min-w-0 gap-4">
      <TabsList variant={embedded ? 'line' : 'default'} aria-label={t('Admin.headline')} className="!h-auto w-full max-w-full flex-wrap justify-start gap-x-1 gap-y-2 overflow-visible [&>button]:min-h-10 [&>button]:whitespace-normal"><TabsTrigger value="provider">{t('Admin.provider')}</TabsTrigger><TabsTrigger value="models">{t('Admin.models')}</TabsTrigger><TabsTrigger value="users">{t('Admin.users')}</TabsTrigger></TabsList>
      {status && <p role={status === 'saved' ? 'status' : 'alert'} className="text-sm">{status === 'saved' ? t('Admin.saved') : t(`Errors.${status}`)}</p>}
      <TabsContent value="provider" className={cn('grid min-w-0 items-start gap-4', !embedded && 'lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]')}>
        <Card className={surface}>{!embedded && <CardHeader><CardTitle>{t(`Agents.${target}`)}</CardTitle></CardHeader>}<CardContent className={cn('grid min-w-0 gap-4', padding)}>
          <p className="text-sm text-muted-foreground">{t(target === 'openai' ? 'Admin.openaiDescription' : 'Admin.adapterDescription')}</p>
          <dl className="grid gap-2 text-sm">
            <div className="flex flex-wrap justify-between gap-2"><dt>{t('Admin.connection')}</dt><dd><Badge variant="outline">{t(refreshing ? 'Admin.refreshing' : `Admin.connectionState.${provider.connection}`)}</Badge></dd></div>
            <div className="flex flex-wrap justify-between gap-2"><dt>{t('Admin.credential')}</dt><dd>{t(provider.credentialPresent ? 'Admin.configured' : 'Admin.notConfirmed')}</dd></div>
            <div className="flex flex-wrap justify-between gap-2"><dt>{t('Admin.defaultModel')}</dt><dd>{provider.defaultModel ? modelExternalId(target, provider.defaultModel) : t('Admin.notConfigured')}</dd></div>
          </dl>
          {!provider.credentialPresent && <p className="text-sm text-muted-foreground">{t('Admin.credentialHelp')}</p>}
          <label className="flex items-center gap-3 text-sm"><Checkbox checked={provider.enabled} disabled={pending} onCheckedChange={(checked) => void save({ action: 'provider', enabled: checked === true })} />{t('Admin.enableProvider', { provider: t(`Agents.${target}`) })}</label>
          <Button type="button" variant="outline" className="w-fit" disabled={pending || refreshing} onClick={() => void save({ action: 'refresh' })}>{t('Admin.refresh')}</Button>
        </CardContent></Card>
        <Card className={cn(surface, embedded && 'border-t border-border pt-4')}><CardHeader className={padding}><CardTitle>{t('Admin.audit')}</CardTitle></CardHeader><CardContent className={padding}>
          {events.length ? <ul className="grid gap-2 text-sm">{events.map(({ id, action }) => <li key={id}>{t(`Admin.event.${action as ModelAdminAction['action'] | 'bootstrap'}`)}</li>)}</ul> : <p className="text-sm text-muted-foreground">{t('Admin.noEvents')}</p>}
        </CardContent></Card>
      </TabsContent>
      <TabsContent value="models"><Card className={surface}><CardHeader className={padding}><CardTitle>{t('Admin.models')}</CardTitle></CardHeader><CardContent className={cn('grid min-w-0 gap-4', padding)}>
        <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="grid gap-2"><Label htmlFor="catalog-search">{t('Admin.search')}</Label><Input id="catalog-search" type="search" value={search} onChange={(event) => setSearch(event.currentTarget.value)} /></div>
          <div className="grid gap-2"><Label htmlFor="catalog-filter">{t('Admin.filter')}</Label><Choice id="catalog-filter" value={filter} onChange={setFilter} items={filterStates.map((value) => ({ value, label: t(`Admin.filters.${value}`) }))} /></div>
        </div>
        <Table><TableHeader><TableRow><TableHead>{modelLabel}</TableHead><TableHead>{t('Admin.category')}</TableHead><TableHead>{t('Admin.status')}</TableHead><TableHead>{t('Admin.actions')}</TableHead></TableRow></TableHeader>
          <TableBody>{visible.map((row) => <TableRow key={row.id}>
            <TableCell className="whitespace-normal [overflow-wrap:anywhere]">{modelExternalId(target, row.id)}</TableCell><TableCell>{t(`Admin.categoryValue.${category(target, row.id)}`)}</TableCell>
            <TableCell><div className="flex flex-wrap gap-1"><Badge variant="outline">{t(row.discovered ? 'Admin.discovered' : 'Admin.notDiscovered')}</Badge>{known(target, row.id) && <Badge variant="outline">{t('Admin.compatible')}</Badge>}{row.enabled && <Badge>{t('Admin.enabled')}</Badge>}{target !== 'openai' && known(target, row.id) && <Badge variant="outline">{t('Admin.controlled')}</Badge>}</div></TableCell>
            <TableCell><ModelSheet target={target} key={`${row.id}:${row.enabled}:${row.efforts.join(',')}:${row.id === provider.defaultModel}`} entry={row} isDefault={row.id === provider.defaultModel} disabled={pending} save={save} /></TableCell>
          </TableRow>)}</TableBody>
        </Table>
        {!visible.length && <p className="text-sm text-muted-foreground">{t('Admin.noMatches')}</p>}
      </CardContent></Card></TabsContent>
      <TabsContent value="users">
        <AccountAccess accounts={accounts} grants={grants} models={models.map(entry => ({ ...entry, providerEnabled: provider.enabled }))} endpoint={endpoint} />
      </TabsContent>
    </Tabs>
  );
}
