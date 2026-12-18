'use client';
import { ActionDialog } from '@/components/ui/action-dialog';


import { connectionOffersTool, controlledTools, controlledToolSchema, type ControlledTool, type ApiError, type IntegrationAction, taskConfirmationSchema, toolArgumentsSchema, toolCodes, toolJobSchema, toolTranslationKeys } from '@overdot/core';
import type { integrationRepository } from '@overdot/db/workspace';
import { Plug, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { post } from '@/lib/http-client';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Checkbox } from './ui/checkbox';
import { Choice, SearchChoice } from './ui/choice';
import { Input, Label } from './ui/fields';

export type Inventory = Awaited<ReturnType<ReturnType<typeof integrationRepository>['inventory']>>;
type Connection = Inventory['connections'][number];

function ConnectionSettings({ entry, busy, save }: {
  entry: Connection; busy: boolean;  save: (action: IntegrationAction) => Promise<void>;
}) {
  const t = useTranslations('Tools');
  const [name, setName] = useState(entry.name);
  const [enabled, setEnabled] = useState(entry.enabled);
  const [tools, setTools] = useState(entry.tools);
  const hub=useTranslations('Hub');
  return (
    <article id={`integration-${entry.id}`} className="min-w-0 scroll-mt-24 rounded-xl border border-border target:ring-1 target:ring-ring">
      <div className="flex min-w-0 flex-wrap items-center gap-2.5 rounded-xl px-3 py-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-border bg-background text-muted-foreground"><Plug aria-hidden="true" className="size-4" /></span>
        <span dir="auto" className="min-w-20 flex-1 text-sm font-semibold [overflow-wrap:anywhere]">{entry.name}</span>
        <Badge variant="outline" className="max-w-full whitespace-normal">{t(`discovery.${entry.discoverState}`)}</Badge>
        <ActionDialog label={hub('edit')} busy={busy}>
          <div className="grid min-w-0 gap-4">
        <form className="grid gap-3" onSubmit={(event) => { event.preventDefault(); void save({ action: 'policy', id: entry.id, name, enabled, tools }); }}>
          <div className="grid max-w-lg gap-1.5"><Label htmlFor={`connection-name-${entry.id}`}>{t('name')}</Label><Input id={`connection-name-${entry.id}`} value={name} onChange={(event) => setName(event.currentTarget.value)} maxLength={64} required /></div>
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={enabled} onCheckedChange={(checked) => setEnabled(checked === true)} />{t('enabled')}</label>
          {entry.discoverState === 'ready' && <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">{t('available')}</legend>
            {controlledTools.map((tool) => <label key={tool} className="flex items-center gap-2 text-sm"><Checkbox checked={tools.includes(tool)}
              onCheckedChange={(checked) => setTools((prior) => checked ? [...new Set([...prior, tool])] : prior.filter((id) => id !== tool))} />{t(`names.${toolTranslationKeys[tool]}`)}</label>)}
          </fieldset>}
          <div className="flex flex-wrap gap-2"><Button size="sm" disabled={busy}>{t('save')}</Button>
            <Button type="button" size="sm" variant="outline" disabled={busy || entry.discoverState === 'pending'} onClick={() => void save({ action: 'discover', id: entry.id })}>{t('discover')}</Button></div>
        </form>
        {entry.discoverState === 'ready' && <details className="text-sm"><summary className="cursor-pointer font-medium">{t('schemas')}</summary>
          <pre className="mt-2 overflow-auto rounded-lg bg-muted p-3 text-xs">{JSON.stringify(z.toJSONSchema(toolArgumentsSchema), null, 2)}</pre></details>}
      </div>
      </ActionDialog></div>
    </article>
  );
}

export function IntegrationsPanel({ inventory, agents, initialAgent }: { inventory: Inventory; agents: { id: string; name: string | null }[]; initialAgent?: string }) {
  const t = useTranslations();
  const router = useRouter();
  const [name, setName] = useState('');
  const [query, setQuery] = useState('');
  const [agentId, setAgent] = useState(initialAgent ?? agents[0]?.id ?? '');
  const [connectionId, setConnection] = useState('');
  const [tool, setTool] = useState<ControlledTool>('read_catalog');
  const [code, setCode] = useState<string>(toolCodes[0]);
  const [status, setStatus] = useState<ApiError | 'saved'>();
  const [busy, setBusy] = useState(false);
  const last = useRef<{ key: string; requestId: string } | null>(null);
  const [creating,createModal]=useState(false);
  const discoveryPending = inventory.connections.some(({ discoverState }) => discoverState === 'pending');
  useEffect(() => {
    if (!discoveryPending) return;
    const timer = setInterval(() => router.refresh(), 800);
    return () => clearInterval(timer);
  }, [router, discoveryPending]);
  const connection = inventory.connections.find(({ id }) => id === connectionId);
  const connectionQuery = query.trim().toLocaleLowerCase();
  const visibleConnections = inventory.connections.filter(({ name }) => name.toLocaleLowerCase().includes(connectionQuery));
  const granted = inventory.grants.some((grant) => grant.agentId === agentId && grant.connectionId === connectionId && grant.tool === tool);
  const enabled = !!connection && connectionOffersTool(connection, tool);

  async function save(action: IntegrationAction) {
    setBusy(true); setStatus(undefined);
    const response = await post('/api/integrations', action, z.object({ saved: z.literal(true) }));
    setBusy(false);
    if ('error' in response) setStatus(response.error);
    else { if (action.action === 'create') {setName('');createModal(false);} setStatus('saved'); router.refresh(); }
  }

  async function enqueue() {
    const values = { agentId, connectionId, tool, parameters: { code } };
    const key = JSON.stringify(values);
    const requestId = last.current?.key === key ? last.current.requestId : crypto.randomUUID();
    const input = toolJobSchema.safeParse({ ...values, requestId });
    if (!input.success) { setStatus('invalid'); return; }
    last.current = { key, requestId };
    setBusy(true); setStatus(undefined);
    const response = await post('/api/tool-tasks', input.data, taskConfirmationSchema);
    setBusy(false);
    if ('error' in response) setStatus(response.error);
    else router.push(`/workspace/tasks/${response.data.id}`);
  }

  function create(event: FormEvent<HTMLFormElement>) { event.preventDefault(); void save({ action: 'create', name }); }

  return (
    <div className="grid min-w-0 gap-5">
      {status && <p role={status === 'saved' ? 'status' : 'alert'} className="text-sm">{status === 'saved' ? t('Tools.saved') : t(`Errors.${status}`)}</p>}
      <ActionDialog label={t('Tools.add')} open={creating} onOpenChange={createModal} busy={busy}>
      <form onSubmit={create} className="grid min-w-0 gap-2 rounded-xl border border-border bg-sidebar p-3.5">
        <p className="text-sm text-muted-foreground">{t('Tools.fixedTransport')}</p>
        <div className="grid min-w-0 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
          <div className="grid min-w-0 gap-1.5"><Label htmlFor="new-connection">{t('Tools.name')}</Label><Input id="new-connection" value={name} onChange={(event) => setName(event.currentTarget.value)} maxLength={64} required /></div>
          <Button className="w-fit" disabled={busy}><Plus aria-hidden="true" />{t('Tools.add')}</Button>
        </div>
      </form>
      {status&&status!=='saved'&&<p role="alert">{t(`Errors.${status}`)}</p>}
      </ActionDialog>
      <section aria-label={t('Tools.connections')} className="grid min-w-0 gap-3.5">
        {!!inventory.connections.length && <div className="grid max-w-2xl gap-1.5">
          <Label htmlFor="mcp-connection-search">{t('Settings.searchConnections')}</Label>
          <Input id="mcp-connection-search" type="search" value={query} onChange={(event) => setQuery(event.currentTarget.value)} />
          <p className="text-xs text-muted-foreground">{t('Settings.connectionResults', { shown: visibleConnections.length, total: inventory.connections.length })}</p>
        </div>}
        {visibleConnections.map((entry) => <ConnectionSettings key={`${entry.id}:${entry.revision}`} entry={entry} busy={busy} save={save} />)}
        {visibleConnections.length === 0 && <p className="rounded-xl border border-border px-3.5 py-3 text-sm text-muted-foreground">{t(inventory.connections.length ? 'Common.noOptions' : 'Settings.noConnections')}</p>}
      </section>
      <Card className="min-w-0 gap-3 py-4 shadow-none"><CardHeader className="px-3.5"><CardTitle>{t('Tools.assignment')}</CardTitle></CardHeader><CardContent className="grid min-w-0 gap-3 px-3.5 sm:grid-cols-2">
        <div className="grid min-w-0 gap-1.5">
          <Label htmlFor="integration-agent">{t('Workspace.agent')}</Label><SearchChoice id="integration-agent" value={agentId} onChange={setAgent} items={agents.map(({ id, name }) => ({ value: id, label: name ?? t('Agents.defaultName') }))} />
        </div>
        <div className="grid min-w-0 gap-1.5">
          <Label htmlFor="integration-connection">{t('Tools.connection')}</Label><SearchChoice id="integration-connection" value={connectionId} onChange={setConnection} items={inventory.connections.map(({ id, name }) => ({ value: id, label: name }))} />
        </div>
        <div className="grid min-w-0 gap-1.5">
          <Label htmlFor="integration-tool">{t('Tools.tool')}</Label><Choice id="integration-tool" value={tool} onChange={(value) => setTool(controlledToolSchema.parse(value))} items={controlledTools.map((value) => ({ value, label: t(`Tools.names.${toolTranslationKeys[value]}`) }))} />
        </div>
        <Button type="button" variant="outline" className="w-fit self-end" disabled={busy || !agentId || !connectionId || (!granted && !enabled)}
          onClick={() => void save({ action: 'assign', id: connectionId, agentId, tool, allowed: !granted })}>{t(granted ? 'Tools.revoke' : 'Tools.assign')}</Button>
        <div className="grid gap-3 border-t border-border pt-3 sm:col-span-2">
          <p className="text-sm text-muted-foreground">{t(tool === 'stage_review' ? 'Tools.protectedHint' : 'Tools.readHint')}</p>
          <div className="grid w-fit gap-1.5"><Label htmlFor="tool-code">{t('Tools.code')}</Label><Choice id="tool-code" value={code} onChange={setCode} items={toolCodes.map((value) => ({ value, label: value }))} /></div>
          <Button className="w-fit" disabled={busy || !enabled || !granted} onClick={enqueue}>{t('Tools.enqueue')}</Button>
        </div>
      </CardContent></Card>
    </div>
  );
}
