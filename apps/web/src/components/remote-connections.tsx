'use client';

import Link from 'next/link';

import { type ApiError, type Connector, type ConnectorAction, type ConnectorProfile, resourceIdSchema } from '@overdot/core';
import {McpEffect} from './mcp-effect';
import {ApiForm} from './api-form';
import { ManualForm, ToolForm } from './manual-server';
import { ActionDialog } from './ui/action-dialog';
import { CloudSun, Globe, RefreshCw, SquareArrowOutUpRight } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import { post } from '@/lib/http-client';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Choice } from './ui/choice';
import { Checkbox } from './ui/checkbox';
import { Input, Label } from './ui/fields';

type Options = {
  effects?:boolean;oauth?:boolean;catalog?:boolean;
  credentials: boolean;
  profiles: ConnectorProfile[];
  agents: { id: string; name: string | null }[];
  initial?: string;
};
type Send = (action: ConnectorAction) => Promise<void>;
function ServiceForm({
  profiles,
  agents,
  initial,
  connection: c,
  send,
  busy,
}: Options & { connection?: Connector; send: Send; busy: boolean }) {
  const t = useTranslations();
  const id = useId();
  const [profile, setProfile] = useState(c?.profile ?? 'open-meteo');
  const current = profiles.find((p) => p.id === profile);
  const [name, setName] = useState(c?.name ?? t('Hub.weather'));
  const [latitude, lat] = useState(String(c?.latitude ?? 40.4168)),
    [longitude, lon] = useState(String(c?.longitude ?? -3.7038));
  const [agent, setAgent] = useState(agents.some((a) => a.id === c?.agentId) ? c!.agentId! : (initial ?? 'none'));
  const [enabled, enable] = useState(c?.enabled ?? false);
  const ready =
    c?.state === 'ready' && profile === c.profile && Number(latitude) === c.latitude && Number(longitude) === c.longitude;
  return (
    <form
      className="grid min-w-0 gap-4 py-3"
      onSubmit={(e) => {
        e.preventDefault();
        const config = { profile, name, latitude: Number(latitude), longitude: Number(longitude) };
        void send(
          c
            ? {
                action: 'update',
                config,
                id: c.id,
                revision: c.revision,
                agentId: agent === 'none' ? null : agent,
                enabled: enabled && ready && agent !== 'none',
              }
            : { action: 'create', config },
        );
      }}
    >
      <Label>
        {t('Hub.name')}
        <Input className="mt-1.5" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
      </Label>
      {c?.manual ? (
        <div className="grid min-w-0 gap-2 text-sm">
          <p>{t(c.manual.dynamic?'Learn.range':'Focus.onlyProbe')}</p>
          <code className="break-all">
            {c.manual.tool} {c.manual.parameters}
          </code>
        </div>
      ) : (
        <>
          <div className="grid gap-1.5">
            <Label htmlFor={id}>{t('Hub.profile')}</Label>
            <Choice
              id={id}
              items={profiles.map((p) => ({ value: p.id, label: p.id === 'open-meteo' ? 'Open-Meteo' : p.id }))}
              value={profile}
              onChange={(p) => {
                setProfile(p);
                if (!c) setName(p === 'open-meteo' ? t('Hub.weather') : p);
              }}
            />
          </div>
          {current && (
            <div className="min-w-0 space-y-1 rounded-xl bg-sidebar p-3 text-xs">
              <p className="break-all font-mono" dir="ltr">
                {current.url}
              </p>
              <p>
                {t('Hub.transport')} · {t(`Hub.${current.transport}`)}
              </p>
              <p>
                {t('Hub.auth')} · {t(`Hub.${current.auth}`)}
              </p>
              <p>
                {t('Hub.readOnly')} · <code className="break-all">{current.tool}</code>
              </p>
            </div>
          )}
          {profile === 'open-meteo' && (
            <div className="grid grid-cols-2 gap-3">
              <Label>
                {t('Hub.latitude')}
                <Input
                  className="mt-1"
                  required
                  type="number"
                  step="any"
                  min={-90}
                  max={90}
                  value={latitude}
                  onChange={(e) => lat(e.target.value)}
                />
              </Label>
              <Label>
                {t('Hub.longitude')}
                <Input
                  className="mt-1"
                  required
                  type="number"
                  step="any"
                  min={-180}
                  max={180}
                  value={longitude}
                  onChange={(e) => lon(e.target.value)}
                />
              </Label>
            </div>
          )}
        </>
      )}
      {c && (
        <>
          <div className="grid gap-1.5">
            <Label htmlFor={id + 'agent'}>{t('Hub.liveAgent')}</Label>
            <Choice
              id={id + 'agent'}
              items={[
                { value: 'none', label: t('Hub.unassigned') },
                ...agents.map((a) => ({ value: a.id, label: a.name ?? t('Agents.defaultName') })),
              ]}
              value={agent}
              onChange={setAgent}
            />
          </div>
          {!agents.length && (
            <Link className="text-sm underline" href="/workspace/agents">
              {t('Hub.needLive')}
            </Link>
          )}
          {ready ? (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={enabled && agent !== 'none'}
                disabled={agent === 'none'}
                onCheckedChange={(v) => enable(!!v)}
              />
              {t('Hub.enabled')}
            </label>
          ) : (
            <p className="text-sm text-muted-foreground">{t('Hub.resetHint')}</p>
          )}
        </>
      )}
      <Button className="w-fit" disabled={(!current && !c?.manual) || busy || !name.trim()}>
        {t(c ? 'Hub.save' : 'Hub.newService')}
      </Button>
    </form>
  );
}

function Reading({ item }: { item: Connector }) {
  const t = useTranslations('Hub');
  if (item.profile !== 'open-meteo' || !item.reading)
    return <p className="max-h-60 overflow-auto whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{item.reading}</p>;
  const { timezone, current_weather: weather } = JSON.parse(item.reading);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <strong className="text-2xl tracking-tight">{weather.temperature} °C</strong>
      <div className="text-xs leading-5">
        <p>
          {t('wind')} · {weather.windspeed} km/h
        </p>
        <p>
          {weather.time.replace('T', ' ')} · {timezone}
        </p>
      </div>
      <a
        className="inline-flex items-center gap-1 text-xs underline"
        href="https://open-meteo.com/"
        target="_blank"
        rel="noreferrer"
      >
        {t('weatherSource')} <SquareArrowOutUpRight className="size-3" />
      </a>
    </div>
  );
}

export function RemoteConnections({ connections, ...options }: Options & { connections: Connector[] }) {
  const t = useTranslations(),
    router = useRouter();
  const [modal, open] = useState<string>(),
    [busy, setBusy] = useState(false),
    [search, query] = useState('');
  const [error, setError] = useState<ApiError>();
  const pending = connections.some((x) => x.state === 'pending' || x.state === 'testing');
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => router.refresh(), 1800);
    return () => clearInterval(timer);
  }, [pending, router]);
  const send: Send = async (action) => {
    setBusy(true);
    setError(undefined);
    const result = await post('/api/connectors', action, resourceIdSchema);
    setBusy(false);
    if ('error' in result) {
      setError(result.error);
      return;
    }
    if (action.action === 'analyze') {
      router.push('/workspace/tasks/' + result.data.id);
      return;
    }
    open(undefined);
    if (action.action === 'create' || action.action==='api'||action.action === 'connect') {
      query('');
    }
    router.refresh();
  };
  function dialog(key: string, label: string, form: React.ReactNode, primary = false) {
    return (
      <ActionDialog
        key={key}
        label={label}
        primary={primary}
        busy={busy}
        open={modal === key}
        onOpenChange={(v) => {
          open(v ? key : undefined);
          setError(undefined);
        }}
      >
        {form}
        {modal === key && error && (
          <p role="alert" className="mt-2 text-sm text-danger">
            {t(`Errors.${error}`)}
          </p>
        )}
      </ActionDialog>
    );
  }
  return (
    <section className="grid min-w-0 gap-4" aria-labelledby="remote-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="remote-heading" className="text-lg font-semibold">
          {t('Hub.remote')}
        </h3>
        <div className="flex flex-wrap gap-2">
          {dialog('api',t('Advance.api'),<ApiForm credentials={options.credentials} send={send} busy={busy}/>)}
          {dialog(
            'manual',
            t('Focus.manual'),
            <ManualForm catalog={options.catalog} oauth={options.oauth} send={send} busy={busy} credentials={options.credentials} />,
            true,
          )}
          {dialog(
            'preset',
            t('Focus.preset'),
            <>
              <p className="text-sm text-muted-foreground">{t('Hub.remoteIntro')}</p>
              <ServiceForm {...options} busy={busy} send={send} />
            </>,
          )}
        </div>
      </div>
      <p className="text-sm leading-6 text-muted-foreground">{t('Focus.manualIntro')}</p>
      {error && !modal && (
        <p role="alert" className="text-sm text-danger">
          {t(`Errors.${error}`)}
        </p>
      )}
      {!!connections.length && (
        <Input
          type="search"
          aria-label={t('Hub.remoteSearch')}
          placeholder={t('Hub.remoteSearch')}
          value={search}
          onChange={(e) => query(e.target.value)}
        />
      )}
      {connections
        .filter((item) =>
          [
            item.name,
            item.manual?.url,
            item.profile,
            ...item.tools,
            options.profiles.find((p) => p.id === item.profile)?.url,
          ]
            .join(' ')
            .toLowerCase()
            .includes(search.trim().toLowerCase()),
        )
        .map((item) => {
          const profile = item.manual ?? options.profiles.find((p) => p.id === item.profile);
          const agent = options.agents.find((a) => a.id === item.agentId);
          const working = ['pending', 'testing'].includes(item.state);
          const Icon = item.profile === 'open-meteo' ? CloudSun : Globe;
          const ref = { id: item.id, revision: item.revision };
          return (
            <article
              id={'remote-' + item.id}
              className="grid min-w-0 scroll-mt-24 gap-3 rounded-2xl border p-4"
              key={item.id}
            >
              <header className="flex flex-wrap items-center gap-3">
                <span className="rounded-xl bg-sidebar p-2">
                  <Icon className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <h4 className="truncate font-semibold">{item.name}</h4>
                  <p className="text-xs text-muted-foreground">
                    {profile ? new URL(profile.url).hostname : item.profile} ·{' '}
                    {options.effects&&item.manual&&item.state==='ready'&&item.discovered.some(x=>x.writable)&&dialog(item.id+'effect',t('Learn.write'),<McpEffect connection={item}/>)}
                {item.enabled && agent ? (agent.name ?? t('Agents.defaultName')) : t('Hub.unassigned')}
                  </p>
                </div>
                <Badge variant="outline">{t(`Hub.${item.state}`)}</Badge>
              </header>
              {item.state === 'failed' && (
                <p className="text-sm text-danger">
                  {t(item.failure === 'authentication' ? 'Focus.invalidAuth' : 'Hub.unavailable')}
                </p>
              )}
              {item.manual && (
                <div className="grid min-w-0 gap-2 text-xs text-muted-foreground">
                  <code className="break-all">{item.manual.url}</code>
                  <p>
                    {item.manual.rest?t('Advance.apiRead'):t(`Hub.${item.manual.transport}`)} ·{' '}
                    {item.manual.auth === 'none' ? t('Hub.none') : t(`Focus.${item.manual.auth}`)}
                    {item.manual.tool && ' · ' + item.manual.tool}
                  </p>
                  {item.state === 'ready' && !item.reading && (
                    <p>{t(item.discovered.some((x) => x.readable) ? 'Focus.probeEmpty' : 'Focus.noTools')}</p>
                  )}
                </div>
              )}
              {item.reading && (
                <div className="min-w-0 rounded-xl bg-sidebar p-3">
                  <p className="mb-1 text-xs font-medium text-muted-foreground">{t('Hub.tested')}</p>
                  <Reading item={item} />
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={busy || working || !profile}
                  size="sm"
                  variant="outline"
                  onClick={() => void send({ action: 'test', ...ref })}
                >
                  <RefreshCw />
                  {t('Hub.test')}
                </Button>
                {!working &&
                  item.manual &&
                  item.discovered.some((x) => x.readable) &&
                  dialog(
                    item.id + 'tool',
                    t('Focus.pickTool'),
                    <ToolForm item={item} send={send} busy={busy} />,
                    !item.reading,
                  )}
                {item.enabled && agent && item.state === 'ready' && (
                  dialog(item.id + 'analyze', t('Hub.analyze'), (
                    <form className="grid gap-4 text-sm" onSubmit={event=>{event.preventDefault();const objective=String(new FormData(event.currentTarget).get('objective')??'').trim();void send({action:'analyze',...ref,requestId:crypto.randomUUID(),objective:objective||undefined})}}>
                      <p className="font-semibold">{item.name} · {agent.name ?? t('Agents.defaultName')}</p>
                      <p>{t('Hub.analyzeInfo')}</p>
                      {item.manual?.dynamic&&<Label>{t('Tasks.objective')}<Input name="objective" maxLength={800}/></Label>}
                      <Button type="submit" disabled={busy}>
                        {t('Tasks.create')}
                      </Button>
                    </form>
                  ), true)
                )}
              </div>
              {item.discovered.some(x=>x.truncated)&&<p className="text-sm">{t('Learn.truncated')}</p>}
              {item.enabled && <p className="text-xs text-muted-foreground">{t('Hub.analyzeInfo')}</p>}
              {!!item.tools.length && (
                <details className="text-sm">
                  <summary className="cursor-pointer">{t('Hub.discovered', { count: item.tools.length })}</summary>
                  <ul className="mt-2 grid gap-1.5">
                    {item.tools.map((tool) => (
                      <li key={tool} className="break-all text-xs">
                        <code>{tool}</code>
                        {tool === profile?.tool && (
                          <Badge variant="outline" className="ms-2">
                            {t('Hub.readOnly')}
                          </Badge>
                        )}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              <div className="flex flex-wrap gap-2 border-t pt-3">
                {(!item.manual || !!item.reading) &&
                  dialog(
                    item.id + 'edit',
                    t(item.manual ? 'Focus.chooseAgent' : 'Hub.edit'),
                    <ServiceForm {...options} key={item.revision} connection={item} send={send} busy={busy || working} />,
                  )}
                {item.manual && !item.manual.rest &&
                  !working &&
                  dialog(
                    item.id + 'rotate',
                    t('Focus.rotate'),
                    <ManualForm oauth={options.oauth} credentials={options.credentials} item={item} busy={busy} send={send} />,
                  )}
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-danger"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm(t('Hub.removeConfirm'))) void send({ action: 'remove', ...ref });
                  }}
                >
                  {t('Hub.remove')}
                </Button>
              </div>
            </article>
          );
        })}
    </section>
  );
}
