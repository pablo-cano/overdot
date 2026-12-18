'use client';
import {McpCard} from './mcp-card';
import {
  type Connector,
  type ConnectorAction,
  type ManualServer,
  periodFields,
  manualServer,
  mcpParameters,
} from '@overdot/core';
import { post } from '@/lib/http-client';
import { z } from 'zod';
import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from './ui/button';
import { Checkbox } from './ui/checkbox';
import { Choice } from './ui/choice';
import { Input, Label, Textarea } from './ui/fields';

type Props = { busy: boolean; send: (action: ConnectorAction) => Promise<void> };
const catalogue = [
  { name: 'Microsoft Learn', url: 'https://learn.microsoft.com/api/mcp', oauth: false },
  { name: 'DeepWiki', url: 'https://mcp.deepwiki.com/mcp', oauth: false },
  { name: 'Linear', url: 'https://mcp.linear.app/mcp', oauth: true },
  { name: 'Notion', url: 'https://mcp.notion.com/mcp', oauth: true },
];

export function ManualForm({
  catalog,
  item,
  busy,
  send,
  credentials,
  oauth,
}: Props & { catalog?: boolean; oauth?: boolean; item?: Connector; credentials: boolean }) {
  const initial = item?.manual;
  const [name, setName] = useState(item?.name ?? '');
  const [url, setUrl] = useState(initial?.url ?? '');
  const [transport, choose] = useState<ManualServer['transport']>(initial?.transport ?? 'http');
  const [auth, change] = useState<ManualServer['auth'] | 'oauth'>(
    oauth && item?.manual?.oauth ? 'oauth' : (initial?.auth ?? 'none'),
  );
  const [failed, fail] = useState(false);
  const [pending, wait] = useState(false);
  const [header, label] = useState(initial?.header ?? 'X-API-Key');
  const id = useId();
  const t = useTranslations();
  const server = manualServer.safeParse({
    url: url.trim(),
    transport,
    auth: auth === 'oauth' ? 'bearer' : auth,
    header: auth === 'header' ? header.trim() : 'X-API-Key',
  });
  const bad = server.error?.issues[0]?.path[0];
  return (
    <form
      className="grid min-w-0 gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!server.success) return;
        if (auth === 'oauth') {
          wait(true);
          fail(false);
          void post(
            '/api/connectors/oauth',
            { server: server.data, name, replace: item ? { id: item.id, revision: item.revision } : undefined },
            z.object({ url: z.url({ protocol: /^https$/u }) }),
          ).then((r) => {
            if ('error' in r) {
              fail(true);
              wait(false);
            } else window.location.assign(r.data.url);
          });
          return;
        }
        const data = new FormData(event.currentTarget);
        const raw = String(data.get('secret') ?? '');
        const credential =
          auth === 'none'
            ? undefined
            : auth === 'basic'
              ? btoa(
                  Array.from(new TextEncoder().encode(String(data.get('username')) + ':' + raw), (b) =>
                    String.fromCharCode(b),
                  ).join(''),
                )
              : raw.trim();
        void send({
          action: 'connect',
          name,
          server: server.data,
          credential,
          replace: item ? { id: item.id, revision: item.revision } : undefined,
        });
      }}
    >
      {!item && (
        <fieldset className="grid gap-2">
          <legend className="font-medium">{t('Practice.catalog')}</legend>
          <div className="flex flex-wrap gap-2">
            {catalogue
              .filter((c) => !c.oauth || (catalog && credentials))
              .map((c) => (
                <Button
                  key={c.name}
                  type="button"
                  variant="outline"
                  aria-pressed={url === c.url}
                  disabled={busy}
                  onClick={() => {
                    setName(c.name);
                    setUrl(c.url);
                    choose('http');
                    change(c.oauth ? 'oauth' : 'none');
                    fail(false);
                  }}
                >
                  {c.name}
                </Button>
              ))}
          </div>
          <p className="text-xs text-muted-foreground">{t('Practice.permissions')}</p>
        </fieldset>
      )}
      <p className="text-sm leading-6 text-muted-foreground">{t(item ? 'Focus.rotation' : 'Focus.manualIntro')}</p>
      <div className="grid gap-1.5">
        <Label htmlFor={id + 'name'}>{t('Hub.name')}</Label>
        <Input required maxLength={60} id={id + 'name'} value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={id + 'url'}>{t('Focus.address')}</Label>
        <Input
          id={id + 'url'}
          required
          dir="ltr"
          type="url"
          maxLength={1024}
          autoComplete="off"
          placeholder="https://mcp.example.com/mcp"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
        <p className="text-xs text-muted-foreground">{t('Focus.urlHint')}</p>
        {url && bad === 'url' && <p className="text-sm text-danger">{t('Focus.invalidUrl')}</p>}
      </div>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <div className="grid min-w-0 gap-1.5">
          <Label htmlFor={id + 'protocol'}>{t('Hub.transport')}</Label>
          <Choice
            id={id + 'protocol'}
            value={transport}
            onChange={(value) => choose(value === 'sse' ? 'sse' : 'http')}
            items={(['http', 'sse'] as const).map((value) => ({ value, label: t(`Hub.${value}`) }))}
          />
        </div>
        <div className="grid min-w-0 gap-1.5">
          <Label htmlFor={id + 'auth'}>{t('Hub.auth')}</Label>
          <Choice
            id={id + 'auth'}
            value={auth}
            onChange={(value) => change(value as ManualServer['auth'])}
            items={(['none', 'bearer', 'header', 'basic', ...(oauth ? ['oauth' as const] : [])] as const).map(
              (value) => ({
                value,
                label: value === 'oauth' ? t('Learn.oauth') : value === 'none' ? t('Hub.none') : t(`Focus.${value}`),
              }),
            )}
          />
        </div>
      </div>
      {auth !== 'none' && auth !== 'oauth' && (
        <div key={auth} className="grid min-w-0 gap-2 rounded-xl bg-sidebar p-4">
          {auth === 'header' && (
            <>
              <Label htmlFor={id + 'header'}>{t('Focus.headerName')}</Label>
              <Input
                id={id + 'header'}
                value={header}
                onChange={(e) => label(e.target.value)}
                required
                maxLength={64}
              />
              {bad === 'header' && <p className="text-xs text-danger">{t('Focus.invalidHeader')}</p>}
            </>
          )}
          {auth === 'basic' && (
            <>
              <Label htmlFor={id + 'user'}>{t('Focus.user')}</Label>
              <Input name="username" id={id + 'user'} autoComplete="off" pattern="[^:]+" required maxLength={128} />
            </>
          )}
          <Label htmlFor={id + 'secret'}>
            {t(auth === 'basic' ? 'Focus.password' : auth === 'header' ? 'Focus.secret' : 'Focus.bearer')}
          </Label>
          <Input
            name="secret"
            pattern={auth === 'basic' ? undefined : '[!-~]+'}
            id={id + 'secret'}
            type="password"
            autoComplete="new-password"
            maxLength={auth === 'basic' ? 512 : 4096}
            required
          />
          <p className="text-xs leading-5">{t(credentials ? 'Focus.credentialInfo' : 'Focus.missingKey')}</p>
        </div>
      )}
      <p className="text-xs leading-5 text-muted-foreground">{t(oauth ? 'Learn.oauthHint' : 'Focus.unsupported')}</p>
      {failed && (
        <p role="alert" className="text-sm text-danger">
          {t('Learn.oauthFail')}
        </p>
      )}
      <Button disabled={pending || busy || !server.success || !name.trim() || (auth !== 'none' && !credentials)}>
        {t(busy ? 'Focus.discovering' : 'Focus.discover')}
      </Button>
    </form>
  );
}

export function ToolForm({ item, send, busy }: Props & { item: Connector }) {
  const t = useTranslations('Focus');
  const id = useId();
  const learn = useTranslations('Learn');
  const [dynamic, allow] = useState(!!item.manual?.dynamic);
  const choices = item.discovered.filter((d) => d.readable);
  const [name, select] = useState(item.manual?.tool ?? choices[0]?.name);
  const [params, edit] = useState(item.manual?.parameters ?? '{}');
  const tool = choices.find((x) => x.name === name);
  const valid = mcpParameters.safeParse(params).success;
  return (
    <form
      className="grid min-w-0 gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (tool && valid)
          void send({
            action: 'probe',
            id: item.id,
            revision: item.revision,
            tool: tool.name,
            parameters: params,
            dynamic: dynamic && !!periodFields(params),
          });
      }}
    >
      <Label htmlFor={id}>{t('tool')}</Label>
      <Choice
        id={id}
        value={name}
        onChange={(value) => {
          select(value);
          allow(false);
          edit('{}');
        }}
        items={choices.map((c) => ({ value: c.name, label: c.name }))}
      />
      <p className="text-sm">{t('fields')}</p>
      <pre className="max-h-36 overflow-auto rounded-xl bg-sidebar p-3 text-xs whitespace-pre-wrap [overflow-wrap:anywhere]">
        {tool?.inputs}
      </pre>
      <McpCard inputs={tool?.inputs} value={params} edit={edit}/>
      <Label htmlFor={id + 'args'}>{t('args')}</Label>
      <Textarea
        id={id + 'args'}
        value={params}
        onChange={(e) => edit(e.target.value)}
        dir="ltr"
        spellCheck={false}
        rows={5}
        maxLength={2048}
        className="font-mono"
      />
      {valid && periodFields(params) && (
        <Label className="flex items-center gap-2">
          <Checkbox checked={dynamic} onCheckedChange={(v) => allow(v === true)} />
          {learn('range')}
        </Label>
      )}
      {!valid && <p className="text-sm text-danger">{t('invalidParams')}</p>}
      <p className="text-sm leading-6 text-muted-foreground">{t('probeHint')}</p>
      <Button disabled={busy || !tool || !valid}>{t('probe')}</Button>
    </form>
  );
}
