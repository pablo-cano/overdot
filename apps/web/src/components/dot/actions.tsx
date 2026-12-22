'use client';

import { useState, useEffect } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { z } from 'zod';
import {
  artifactMetadataSchema,
  projectLimits,
  type ApiError,
  type ArtifactMetadata,
  type OpenAIModel,
} from '@overdot/core';
import { automationSnapshotSchema } from '@overdot/core/automation';
import { post } from '@/lib/http-client';
import { useWorkspaceDraft } from '../workspace-session';
import { Button } from '../ui/button';
import { Input } from '../ui/fields';
import { CreateDot } from './create';
import { AutomationActions } from '../automation-actions';
import { TaskForm } from '../tasks/task-form';
import { ProjectEditor } from '../projects/project-editor';
import type { AgentOption } from '../new-conversation';
import { decisionPath, decisionSchema } from './sidebar';
import { projectName, projectAccessRequest, wantsCreation } from './intent';
import { useDotView } from './view';

const project = z.object({ name: z.string(), id: z.uuid() });
const projectList = z.object({
  items: z.array(project),
  olderThan: z.uuid().optional(),
  members: z.array(z.object({ name: z.string(), role: z.enum(['owner', 'admin', 'member']) })).optional(),
});
const queue = z.object({ items: z.array(decisionSchema) });
const schedules = z.object({ items: z.array(automationSnapshotSchema), research: z.boolean() });
const endpoint = '/api/dot/actions';
export type ActionArea = 'projects' | 'approvals' | 'automations' | 'agents' | 'tasks' | 'pages';

function Projects({
  text,
  files,
  conversation,
  go,
}: {
  text: string;
  files: ArtifactMetadata[];
  conversation?: string;
  go: (path: string) => void;
}) {
  const t = useTranslations();
  const { manage, personal, workspace } = useDotView();
  const access = projectAccessRequest(text);
  const [all, set] = useState<z.infer<typeof projectList>>();
  const [before, more] = useState<string>();
  const [create, show] = useState(manage && wantsCreation(text));
  const uploads = files.filter((item) => item.conversationId === conversation && item.origin === 'upload');
  const [file, pick] = useState(uploads.length === 1 ? uploads[0]!.id : '');
  const [value, select] = useState<z.infer<typeof project>>();
  const [saved, done] = useState(false);
  const [pending, wait] = useState(false);
  const [error, fail] = useState<ApiError>();
  useEffect(() => {
    const controller = new AbortController();
    post(endpoint, { area: 'projects', before }, projectList, false, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if ('error' in result) fail(result.error);
      else
        set((previous) =>
          before && previous ? { ...result.data, items: [...previous.items, ...result.data.items] } : result.data,
        );
    });
    return () => controller.abort();
  }, [before]);
  async function copy() {
    if (!value || !file || pending) return;
    wait(true);
    fail(undefined);
    const result = await post('/api/dot/save', { project: value.id, file, conversation }, artifactMetadataSchema);
    wait(false);
    if ('error' in result) fail(result.error);
    else done(true);
  }
  return (
    <>
      {error && <p role="alert">{t(`Errors.${error}`)}</p>}
      {create ? (
        <ProjectEditor
          initialName={wantsCreation(text) ? projectName(text).slice(0, projectLimits.name) : ''}
          onCreated={(id, name) => {
            select({ id, name });
            show(false);
          }}
        />
      ) : value ? (
        <div className="grid gap-3">
          <strong className="break-words">{value.name}</strong>
          <p className="text-sm break-words">
            {personal ? t('Dot.privateProject') : t('Dot.sharedProject', { workspace })}
          </p>
          {all?.members && (
            <details open={access}>
              <summary className="cursor-pointer min-h-11">{t('Organizations.members')}</summary>
              <ul>
                {all.members.map(({ name, role }, index) => (
                  <li key={index} className="break-words">
                    {name} · {t(`Organizations.roles.${role}`)}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {saved ? (
            <p role="status">{t('Advance.saved')}</p>
          ) : (
            manage &&
            !access &&
            uploads.length > 0 && (
              <>
                <label>
                  {t('Dot.copy')}
                  <select
                    value={file}
                    className="mt-1 block min-h-11 w-full rounded-lg border bg-background px-2"
                    onChange={(event) => pick(event.target.value)}
                  >
                    <option value="">—</option>
                    {uploads.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.filename}
                      </option>
                    ))}
                  </select>
                </label>
                <Button type="button" disabled={!file || pending} onClick={copy}>
                  {t('Common.save')}
                </Button>
              </>
            )
          )}
          <Button variant="outline" type="button" onClick={() => go('/workspace/projects/' + value.id)}>
            {t('Projects.backToProject')}
          </Button>
        </div>
      ) : (
        <>
          {manage && !access && (
            <Button type="button" variant="outline" onClick={() => show(true)}>
              {t('Projects.new')}
            </Button>
          )}
          {all && !all.items.length && <p>{t('Projects.empty')}</p>}
          {all?.items
            .slice()
            .sort(
              (a, b) =>
                Number(b.name.toLowerCase() === projectName(text).toLowerCase()) -
                Number(a.name.toLowerCase() === projectName(text).toLowerCase()),
            )
            .map((item) => (
              <Button
                type="button"
                key={item.id}
                variant="ghost"
                className="min-w-0 justify-start"
                onClick={() => select(item)}
              >
                <span className="truncate">{item.name}</span>
              </Button>
            ))}
          {all?.olderThan && (
            <Button type="button" variant="outline" onClick={() => more(all.olderThan)}>
              {t('Dot.more')}
            </Button>
          )}
        </>
      )}
    </>
  );
}

function Inbox({ area, go }: { area: 'automations' | 'approvals'; go: (path: string) => void }) {
  const locale = useLocale();
  const t = useTranslations();
  const { manage } = useDotView();
  const [error, fail] = useState<ApiError>();
  const [jobs, load] = useState<z.infer<typeof schedules>>();
  const [decisions, update] = useState<z.infer<typeof queue>>();
  const [version, refresh] = useState(0);
  const [query, search] = useState('');
  useEffect(() => {
    const c = new AbortController();
    async function read() {
      if (area === 'automations') {
        const data = await post(endpoint, { area }, schedules, false, c.signal);
        if (!c.signal.aborted) {
          if ('error' in data) fail(data.error);
          else load(data.data);
        }
      } else {
        const data = await post(endpoint, { area }, queue, false, c.signal);
        if (!c.signal.aborted) {
          if ('error' in data) fail(data.error);
          else update(data.data);
        }
      }
    }
    void read();
    return () => c.abort();
  }, [area, version]);
  function matches(value: string) {
    return value.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  }
  return (
    <>
      {error && <p role="alert">{t(`Errors.${error}`)}</p>}
      {(jobs ?? decisions)?.items.length === 0 && <p>{t(jobs ? 'Automations.empty' : 'Approvals.empty')}</p>}
      {((jobs ?? decisions)?.items.length ?? 0) > 1 && (
        <Input
          type="search"
          aria-label={t('Workspace.searchLabel')}
          placeholder={t('Workspace.searchLabel')}
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      )}
      {jobs?.items
        .filter((item) => matches(item.name + ' ' + item.objective))
        .map((item) => (
          <details key={item.id} className="grid gap-2 rounded-xl border p-3 break-words">
            <summary className="min-h-11 cursor-pointer font-semibold">{item.name}</summary>
            <p className="my-2">{item.objective}</p>
            {item.nextAt && (
              <p className="mb-2 text-sm">
                {t('Automations.next')} ·{' '}
                {new Intl.DateTimeFormat(locale, {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                  timeZone: item.timeZone,
                }).format(new Date(item.nextAt))}{' '}
                · {item.timeZone}
              </p>
            )}
            {manage && (
              <AutomationActions
                key={item.version}
                item={item}
                researchUnavailable={!!item.researchUrls && !jobs.research}
                onChanged={() => refresh((v) => v + 1)}
              />
            )}
            <Button type="button" variant="ghost" onClick={() => go('/workspace/automations?edit=' + item.id)}>
              {t('Automations.edit')}
            </Button>
          </details>
        ))}
      {decisions?.items
        .filter((item) => matches(item.title))
        .map((item) => (
          <Button
            type="button"
            variant="outline"
            key={item.kind + item.id}
            className="h-auto min-h-11 whitespace-normal break-words"
            onClick={() => go(decisionPath(item))}
          >
            {item.title}
          </Button>
        ))}
    </>
  );
}

export default function Actions({
  area,
  go,
  agent,
  models,
  text,
  project,
  conversation,
  documents,
  files = [],
}: {
  area: ActionArea;
  go: (path: string) => void;
  agent: AgentOption;
  models: readonly OpenAIModel[];
  text: string;
  project?: string;
  conversation?: string;
  documents: boolean;
  files?: ArtifactMetadata[];
}) {
  const t = useTranslations();
  const { manage, workspace } = useDotView();
  const [, savePage] = useWorkspaceDraft('pageSeed', '');
  return (
    <div className="grid min-w-0 gap-3">
      <p className="text-sm text-muted-foreground">
        {workspace} · {agent.name ?? 'Dot'}
      </p>
      {area === 'projects' && <Projects text={text} files={files} conversation={conversation} go={go} />}
      {(area === 'automations' || area === 'approvals') && <Inbox area={area} go={go} />}
      {manage && area === 'agents' && <CreateDot agent={agent} text={text} go={go} models={models} />}
      {manage && area === 'tasks' && (
        <TaskForm
          agents={[agent]}
          models={models}
          projectId={project}
          conversationId={conversation}
          seed={text}
          documents={!!conversation && documents}
          files={files}
        />
      )}
      {manage && area === 'pages' && (
        <Button
          type="button"
          onClick={() => {
            savePage(() => text.slice(0, 2500));
            go('/workspace/pages');
          }}
        >
          {t('Advance.new')}
        </Button>
      )}
      <Button type="button" variant="ghost" onClick={() => go('/workspace/' + area)}>
        {t(`Workspace.${area}`)}
      </Button>
    </div>
  );
}
