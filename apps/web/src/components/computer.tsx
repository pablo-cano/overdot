'use client';
import { McpCard } from './mcp-card';
import { useState } from 'react';
import { limits, rankTools, type ApiError } from '@overdot/core';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { z } from 'zod';
import { post } from '@/lib/http-client';
import { useWorkspaceDraft } from './workspace-session';
import { Button } from './ui/button';
import { Input, Textarea } from './ui/fields';

const response = z.object({
  servers: z.array(z.string()).optional(),
  tools: z
    .array(z.object({ name: z.string(), description: z.string().optional(), inputSchema: z.unknown() }))
    .optional(),
  text: z.string().optional(),
  html: z.string().optional(),
  structured: z.unknown().optional(),
});
const directory = z.object({
  files: z.array(z.string()),
  watch: z.unknown(),
  paused: z.boolean().optional(),
  checkpoints: z.array(z.string()).optional(),
});
const document = z.object({ text: z.string(), revision: z.number() });
function surface(html: string) {
  return html
    .replace(/<[^>]*>/gu, (tag) =>
      /^<\/?(?:article|main|section|h[1-5]|p|strong|span|ul|ol|li|table|tbody|thead|tr|th|td|br|div)>$/iu.test(
        tag,
      )
        ? tag
        : '',
    )
    .replace(
      /<(?!\/?(?:article|main|section|h[1-5]|p|strong|span|ul|ol|li|table|tbody|thead|tr|th|td|br|div)>)/giu,
      '&lt;',
    );
}
export function Computer({ agent }: { agent: string }) {
  const t = useTranslations(),
    router = useRouter();
  const [draft, update] = useWorkspaceDraft('new:home', { agentId: agent, prompt: '' });
  const [goal, request] = useState('');
  const [name, choose] = useState('desk'),
    [servers, list] = useState<string[]>([]),
    [tools, available] = useState<NonNullable<z.infer<typeof response>['tools']>>([]),
    [directoryData, folder] = useState<z.infer<typeof directory>>(),
    [file, changeFile] = useState(''),
    [content, edit] = useState(''),
    [revision, stamp] = useState(0),
    [busy, wait] = useState(false),
    [error, fail] = useState<ApiError>(),
    [text, result] = useState(''),
    [html, render] = useState('');
  async function run(server: string, tool?: string, args: Record<string, unknown> = {}) {
    wait(true);
    fail(undefined);
    result('');
    render('');
    const call = (tool?: string, args: Record<string, unknown> = {}) =>
      post(
        '/api/computer',
        tool ? { name: server, action: 'call', tool, args, confirm: true } : { name: server, action: 'list' },
        response,
      );
    try {
      const res = await call(tool, args);
      if ('error' in res) {
        fail(res.error);
        return;
      }
      if (!tool) {
        choose(server);
        list(res.data.servers ?? []);
        available(res.data.tools ?? []);
      }
      if (server === 'desk') {
        if (tool === 'read' || tool === 'save' || tool === 'restore') {
          const value =
            tool !== 'save'
              ? document.parse(res.data.structured)
              : document.parse({ ...(res.data.structured as object), text: content });
          edit(value.text);
          changeFile(String(args.file));
          stamp(value.revision);
        }
        if (tool === 'remove') {
          edit('');
          stamp(0);
          changeFile('');
        }
        const files = await call('list');
        if ('error' in files) {
          fail(files.error);
          return;
        }
        folder(directory.parse(files.data.structured));
        render(files.data.html ?? '');
      } else render(res.data.html ?? '');
      result(res.data.text ?? '');
    } catch {
      fail('invalid');
    } finally {
      wait(false);
    }
  }
  return (
    <details className="min-w-0 rounded-2xl border bg-card p-5 text-sm">
      <summary className="cursor-pointer text-lg font-semibold">{t('Workflows.computer')}</summary>
      <p className="my-3">{t('Workflows.computerHelp')}</p>
      <fieldset disabled={busy} className="grid min-w-0 gap-3">
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void run(name)}>
            {t(servers.length ? 'Workflows.refresh' : 'Workflows.load')}
          </Button>
          {servers.map((s) => (
            <Button variant="outline" aria-pressed={name === s} key={s} onClick={() => void run(s)}>
              {s}
            </Button>
          ))}
        </div>
        {name === 'desk' && directoryData && (
          <>
            <div className="flex flex-wrap gap-2">
              {directoryData.files.map((f) => (
                <Button size="sm" key={f} variant="outline" onClick={() => void run(name, 'read', { file: f })}>
                  {f}
                </Button>
              ))}
            </div>
            <form
              className="grid gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void run(name, 'save', { file, revision, text: content });
              }}
            >
              <label>
                {t('Workflows.file')} · txt / md / csv / json
                <Input
                  required
                  pattern={'[a-zA-Z0-9_\\-]+[.](txt|csv|json|md)'}
                  maxLength={72}
                  value={file}
                  placeholder="data.csv"
                  onChange={(e) => {
                    changeFile(e.target.value);
                    stamp(0);
                  }}
                />
              </label>
              <Textarea
                aria-label={t('Workflows.file')}
                maxLength={12000}
                value={content}
                onChange={(e) => edit(e.target.value)}
                rows={5}
              />
              <Button>{t('Common.save')}</Button>
            </form>
            {revision > 0 && (
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => void run(name, 'summarize', { file })}>
                  {t('Workflows.summary')}
                </Button>
                <Button variant="outline" onClick={() => void run(name, 'watch', { file })}>
                  {t('Workflows.watch')}
                </Button>
                <Button variant="outline" onClick={() => void run(name, 'checkpoint', { file, revision })}>
                  {t('Flow.checkpoint')}
                </Button>
                {directoryData.checkpoints?.includes(file) && (
                  <details>
                    <summary className="cursor-pointer p-2">{t('Flow.restore')}</summary>
                    <Button variant="outline" onClick={() => void run(name, 'restore', { file, revision })}>
                      {t('Flow.restore')} · {file}
                    </Button>
                  </details>
                )}
                <details>
                  <summary className="cursor-pointer p-2">{t('Workflows.remove')}</summary>
                  <Button variant="outline" onClick={() => void run(name, 'remove', { file, revision })}>
                    {t('Workflows.remove')} · {file}
                  </Button>
                </details>
              </div>
            )}
            {!!directoryData.watch && (
              <>
                <pre className="overflow-auto rounded-lg bg-muted p-2">
                  {JSON.stringify(directoryData.watch, null, 2)}
                </pre>
                <Button
                  variant="outline"
                  onClick={() => void run(name, directoryData.paused ? 'resume' : 'pause')}
                >
                  {t(directoryData.paused ? 'Automations.resume' : 'Automations.pause')}
                </Button>
                <Button onClick={() => void run(name, 'stop')}>{t('Workflows.stop')}</Button>
              </>
            )}
          </>
        )}
        {name !== 'desk' && (
          <label>
            {t('Workflows.rank')}
            <Input value={goal} onChange={(e) => request(e.currentTarget.value)} maxLength={500} />
          </label>
        )}
        {name !== 'desk' &&
          rankTools(tools, goal).map(({ tool, score }, i) => (
            <details key={tool.name}>
              <summary>
                {i === 0 && score > 0 && '★ '}
                {tool.name}
              </summary>
              <p>{tool.description}</p>
              <pre className="overflow-auto">{JSON.stringify(tool.inputSchema, null, 2)}</pre>
              <LocalCard
                name={tool.name}
                schema={tool.inputSchema}
                run={(args) => void run(name, tool.name, args)}
              />
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  try {
                    void run(name, tool.name, JSON.parse(String(new FormData(e.currentTarget).get('args'))));
                  } catch {
                    fail('invalid');
                  }
                }}
              >
                <label>
                  JSON
                  <Textarea name="args" defaultValue="{}" maxLength={12000} />
                </label>
                <Button>
                  {t('Workflows.run')} · {tool.name}
                </Button>
              </form>
            </details>
          ))}
        {html && (
          <iframe
            sandbox=""
            referrerPolicy="no-referrer"
            className="w-full rounded-lg bg-white"
            title="MCP"
            srcDoc={
              '<meta http-equiv="Content-Security-Policy" content="default-src \u0027none\u0027; form-action \u0027none\u0027; base-uri \u0027none\u0027">' +
              surface(html)
            }
          />
        )}
        {text && (
          <>
            <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words">{text}</pre>
            <Button
              disabled={draft.prompt.length + text.length + 2 > limits.prompt}
              onClick={() => {
                update((old) => ({ ...old, prompt: [old.prompt, text].filter(Boolean).join('\n\n') }));
                router.push('/workspace');
              }}
            >
              {t('Workflows.draft')}
            </Button>
          </>
        )}
        {error && <p role="alert">{t(`Errors.${error}`)}</p>}
      </fieldset>
    </details>
  );
}
function LocalCard({
  name,
  schema,
  run,
}: {
  name: string;
  schema: unknown;
  run: (params: Record<string, unknown>) => void;
}) {
  const [args, edit] = useState('{}');
  const t = useTranslations();
  return (
    <McpCard inputs={JSON.stringify(schema)} value={args} edit={edit}>
      <Button variant="outline" type="button" onClick={() => run(JSON.parse(args))}>
        {t('Workflows.run')} · {name}
      </Button>
    </McpCard>
  );
}
