'use client';
import { ActionDialog } from '@/components/ui/action-dialog';


import { connectionOffersTool, controlledTools, preferredToolConnection, protectedTool, taskConfirmationSchema, toolCodes, toolTranslationKeys, type ApiError, type ControlledTool, type Provider } from '@overdot/core';
import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type FormEvent, useRef, useState, useTransition } from 'react';
import { z } from 'zod';
import { post } from '@/lib/http-client';
import type { Inventory } from './integrations-panel';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Choice } from './ui/choice';
import { Label } from './ui/fields';

type Connection = Inventory['connections'][number];
const hasGrant = (inventory: Inventory, connectionId: string, tool: ControlledTool) => inventory.grants.some((grant) => grant.connectionId === connectionId && grant.tool === tool);

function RunTool({ agentId, connectionId, tool, disabled }: { agentId: string; connectionId: string; tool: ControlledTool; disabled: boolean }) {
  const t = useTranslations();
  const router = useRouter();
  const [code, setCode] = useState<string>(toolCodes[0]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError>();
  const last = useRef<{ code: string; requestId: string }>(undefined);
  const id = `code-${connectionId}-${tool}`;

  async function enqueue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || disabled) return;
    const requestId = last.current?.code === code ? last.current.requestId : crypto.randomUUID();
    last.current = { code, requestId };
    setPending(true);
    setError(undefined);
    const response = await post('/api/tool-tasks', { requestId, agentId, connectionId, tool, parameters: { code } }, taskConfirmationSchema);
    if ('error' in response) { setError(response.error); setPending(false); }
    else router.push(`/workspace/tasks/${response.data.id}`);
  }

  return <ActionDialog label={t('AgentTools.run')}>
    <form onSubmit={enqueue} className="mt-3 grid min-w-0 gap-3 rounded-lg bg-sidebar p-3">
      <p className="text-sm text-muted-foreground">{t(protectedTool(tool) ? 'Tools.protectedHint' : 'Tools.readHint')}</p>
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid min-w-32 gap-2">
          <Label htmlFor={id}>{t('Tools.code')}</Label>
          <Choice id={id} value={code} onChange={setCode} disabled={disabled || pending} items={toolCodes.map((value) => ({ value, label: value }))} />
        </div>
        <Button type="submit" disabled={disabled || pending}>{t(pending ? 'AgentTools.queueing' : 'Tools.enqueue')}</Button>
      </div>
      {error && <p role="alert" className="text-sm text-danger">{t(`Errors.${error}`)}</p>}
    </form>
  </ActionDialog>;
}

export function AgentTools({ agentId, inventory, provider, permitted, toolLimit, acceptsDelegation, manage }: {
  agentId: string; inventory: Inventory; provider: Provider; permitted: boolean; toolLimit: number; acceptsDelegation: boolean; manage: boolean;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [refreshing, refresh] = useTransition();
  const [status, setStatus] = useState<ApiError | 'granted' | 'revoked'>();
  const busy = pending || refreshing;
  const integrations = `/workspace/integrations?agent=${agentId}`;
  const modelTasks = provider !== 'deterministic' && permitted;
  const modelConnections = new Map(controlledTools.map((tool) => [tool, preferredToolConnection(inventory.connections.filter((connection) =>
    connectionOffersTool(connection, tool) && hasGrant(inventory, connection.id, tool)))]));

  async function assign(connection: Connection, tool: ControlledTool, allowed: boolean) {
    if (busy) return;
    setStatus(undefined);
    setPending(true);
    const result = await post('/api/integrations', { action: 'assign', id: connection.id, agentId, tool, allowed }, z.object({ saved: z.literal(true) }));
    setPending(false);
    if ('error' in result) setStatus(result.error);
    else { setStatus(allowed ? 'granted' : 'revoked'); refresh(() => router.refresh()); }
  }

  const hint = status === 'granted' || status === 'revoked' ? t(`AgentTools.${status}Feedback`) : undefined;
  return <section aria-labelledby="agent-tools" className="grid min-w-0 gap-4 rounded-2xl border bg-card p-4 sm:p-7">
    <header className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="agent-tools" className="text-xl font-semibold tracking-tight">{t('AgentTools.title')}</h2>
        <Button asChild size="sm" variant="outline"><Link href={integrations}>{t('AgentTools.integrations')}<ArrowUpRight aria-hidden="true" /></Link></Button>
      </div>
      <p className="text-sm text-muted-foreground">{t('AgentTools.hint')}</p>
      <ul className="grid gap-1 rounded-[10px] border bg-sidebar p-3 text-xs leading-5 text-muted-foreground">
        <li>{t(manage ? 'AgentTools.explicitMode' : 'AgentTools.explicitReadOnly')}</li>
        <li>{t(modelTasks ? 'AgentTools.modelMode' : provider === 'deterministic' ? 'AgentTools.demoMode' : 'AgentTools.blockedModel')}</li>
        {permitted && acceptsDelegation && <li>{t(provider === 'deterministic' ? 'AgentTools.demoDelegation' : 'AgentTools.modelDelegation')}</li>}
        <li>{t('AgentTools.chatMode')}</li>
      </ul>
    </header>
    <div aria-live="polite" className="text-sm empty:hidden">{hint}</div>
    {status && status !== 'granted' && status !== 'revoked' && <p role="alert" className="text-sm text-danger">{t(`Errors.${status}`)}</p>}
    {!inventory.connections.length && <p className="border-t pt-4 text-sm text-muted-foreground">{t('AgentTools.empty')}</p>}
    {inventory.connections.map((connection) => <section key={connection.id} aria-labelledby={`mcp-${connection.id}`} className="min-w-0 space-y-3 border-t pt-5">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h3 id={`mcp-${connection.id}`} dir="auto" className="min-w-0 font-semibold [overflow-wrap:anywhere]">{connection.name}</h3>
        <Link className="rounded-sm text-sm font-medium underline underline-offset-4" href={`${integrations}#integration-${connection.id}`}>{t('AgentTools.manageConnection')}</Link>
      </div>
      <div className="flex flex-wrap gap-2"><Badge variant="outline">{t(connection.enabled ? 'AgentTools.connectionOn' : 'AgentTools.connectionOff')}</Badge>
        <Badge variant="outline">{t(`Tools.discovery.${connection.discoverState}`)}</Badge></div>
      <ul className="grid min-w-0 gap-2">{controlledTools.map((tool) => {
        const granted = hasGrant(inventory, connection.id, tool);
        if (connection.discoverState !== 'ready' && !granted && !connection.tools.includes(tool)) return null;
        const offered = connectionOffersTool(connection, tool);
        const active = granted && offered;
        const usedInModelTask = active && modelTasks && modelConnections.get(tool) === connection.id && (!protectedTool(tool) || toolLimit >= 2);
        const name = t(`Tools.names.${toolTranslationKeys[tool]}`);
        return <li key={tool} aria-label={name} className="grid min-w-0 gap-2 rounded-xl border p-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="space-y-2">
              <h4 className="font-medium">{name}</h4>
              <div className="flex flex-wrap gap-1.5">
                <Badge variant="outline">{t(connection.tools.includes(tool) ? 'AgentTools.reviewed' : 'AgentTools.unreviewed')}</Badge>
                <Badge variant={granted ? 'default' : 'outline'}>{t(granted ? 'AgentTools.granted' : 'AgentTools.ungranted')}</Badge>
                {protectedTool(tool) && <Badge variant="outline">{t('AgentTools.protected')}</Badge>}
              </div>
            </div>
            {manage && <Button type="button" size="sm" variant="outline" disabled={busy || (!granted && !offered)} onClick={() => void assign(connection, tool, !granted)}>{t(granted ? 'AgentTools.revoke' : 'AgentTools.grant')}</Button>}
          </div>
          <p className="text-xs text-muted-foreground">{t(!active ? 'AgentTools.unavailable' : usedInModelTask ? 'AgentTools.inModelTask' : 'AgentTools.inToolTask')}</p>
          {manage && active && <RunTool agentId={agentId} connectionId={connection.id} tool={tool} disabled={busy} />}
        </li>;
      })}</ul>
    </section>)}
  </section>;
}
