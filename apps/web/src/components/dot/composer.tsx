'use client';

import dynamic from 'next/dynamic';
import type { ActionArea } from './actions';
import { DocumentChoice, AttachmentPicker } from '../files/file-controls';
import { useState, useRef, useEffect, type ReactNode, type RefObject, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowUp, ArrowUpRight, CalendarClock, Mic, Paperclip, Plus, Square, X } from 'lucide-react';
import {
  acceptsImages,
  artifactFormatFromName,
  artifactLimits,
  mediaLimits,
  isStillImage,
  limits,
  type ApiError,
  type OpenAIModel,
  type ArtifactMetadata,
  type DocumentFormat,
} from '@overdot/core';
import { ChatLimits } from './consumption';
import { DesktopMenu } from '../welcome/desktop-menu';

import { Button } from '../ui/button';
import { Textarea } from '../ui/fields';
import { ActionDialog } from '../ui/action-dialog';
import { workspaceDestinations } from '../workspace-nav';
import type { AgentOption } from '../new-conversation';
import { useDotView } from './view';
import { MemoryChoice } from './memory';

import { weeklyRequest, searchTerms, suggestedArea, wantsCreation, requestedFormat } from './intent';

const Schedule = dynamic(() => import('./schedule').then((module) => module.Schedule));
const VoiceCapture = dynamic(() => import('../files/voice').then((module) => module.VoiceCapture));
const Actions = dynamic(() => import('./actions'));
export function DotComposer({
  models,
  withoutMemory,
  changeMemory,
  conversation,
  files,
  format,
  changeFormat,
  attachments,
  attach,
  input,
  agent,
  text,
  write,
  send,
  locked,
  pending,
  error,
  stop,
  zone = 'UTC',
  documents,
  dictation,
  file,
  choose,
  extra,
  scopeKey,
  previous,
  project,
  disabled,
}: {
  models: readonly OpenAIModel[];
  withoutMemory?: boolean;
  changeMemory: (value: boolean) => void;
  conversation?: string;
  files?: ArtifactMetadata[];
  format?: DocumentFormat;
  changeFormat: (format?: DocumentFormat) => void;
  attachments?: string[];
  attach?: (ids: string[]) => void;
  input: RefObject<HTMLTextAreaElement | null>;
  agent: AgentOption;
  text: string;
  write: (value: string) => void;
  send: (event: FormEvent<HTMLFormElement>) => void;
  locked: boolean;
  pending: boolean;
  error?: ApiError;
  stop?: (button: HTMLButtonElement) => void;
  zone?: string;
  documents: boolean;
  dictation: boolean;
  file?: File;
  choose?: (file?: File) => void;
  extra?: ReactNode;
  scopeKey: string;
  previous?: string;
  project?: string;
  disabled?: boolean;
}) {
  const t = useTranslations();
  const { manage, flags, open, community, personal, desktop, setCurrent, requestHistory } = useDotView();
  useEffect(() => {
    setCurrent(agent.id);
    return () => setCurrent(undefined);
  }, [agent.id, setCurrent]);
  const picker = useRef<HTMLInputElement>(null);
  const [saving, wait] = useState(false);
  const [draftFormat, setDraftFormat] = useState<DocumentFormat>();
  const [draftFiles, setDraftFiles] = useState<string[]>([]);
  const selected = attachments?.length;
  const hasFiles = !!(file || selected);
  const fileNames = (attachments ?? []).map((id) => ({
    id,
    name: files?.find((row) => row.id === id)?.filename ?? t('Files.unknown'),
  }));
  function editDocument(next?: DocumentFormat) {
    setDraftFormat(next);
    setDraftFiles(attachments ?? []);
    show('document');
  }
  function focusInput() {
    requestAnimationFrame(() => input.current?.focus());
  }
  const [dialog, show] = useState<
    'tools' | 'voice' | 'schedule' | 'areas' | 'unavailable' | 'intent' | 'action' | 'document'
  >();
  const [area, select] = useState<ActionArea>('projects');
  const [invalid, report] = useState<string>();
  const [bypass, ask] = useState('');
  const textReady = !!text.trim();
  const suggested = textReady && !hasFiles && !format ? suggestedArea(text) : undefined;
  const destinations = [
    ...workspaceDestinations(flags).filter((d) => d.label !== 'home'),
    { label: 'approvals' as const, href: '/workspace/approvals' },
    { label: 'notifications' as const, href: '/workspace/notifications' },
  ];
  const choices = [
    { label: 'history', title: t('Workspace.searchConversations'), href: '#history' },
    ...destinations.map(({ label, href }) => ({ label, title: t(`Workspace.${label}`), href })),
    ...(community && personal ? [{ label: 'atlas', title: 'Atlas', href: '/workspace/atlas' }] : []),
    ...(community
      ? [{ label: 'about', title: t('Updates.about'), href: '/workspace/settings?section=about' }]
      : []),
    ...(manage
      ? [{ label: 'models', title: t('Settings.providerAccess'), href: '/workspace/settings?section=models' }]
      : []),
    ...(flags.operator
      ? [{ label: 'access', title: t('Access.title'), href: '/workspace/admin?section=users' }]
      : []),
  ];
  const destination = choices.find((d) => d.label === suggested);
  function visit({ label, href }: (typeof choices)[number]) {
    if (label === 'history') {
      close();
      requestHistory(undefined, suggested === 'history' ? searchTerms(text) : undefined);
      return;
    }
    if (
      label === 'automations' ||
      label === 'approvals' ||
      label === 'projects' ||
      label === 'pages' ||
      ((label === 'agents' || label === 'tasks') && manage && (wantsCreation(text) || !textReady))
    ) {
      select(label);
      show('action');
    } else go(label === 'map' && conversation ? href + '?chat=' + conversation : href);
  }
  const document =
    documents && !format && textReady && wantsCreation(text) ? requestedFormat(text) : undefined;
  const repeat =
    previous &&
    /\b(?:esto|lo mismo|this|same thing|la même chose|ceci|questo|lo stesso|dies|dasselbe)\b|이것|이걸/iu.test(
      text,
    )
      ? previous
      : undefined;
  const schedule = textReady && !hasFiles && !format && weeklyRequest(text);
  function close() {
    show(undefined);
  }
  function chooseFile(value: File) {
    if (!documents || !choose || !manage || locked) return;
    const type = artifactFormatFromName(value.name);
    if (!type || type === 'wav') {
      report(t('Dot.fileType'));
      return;
    }
    if (!value.size || value.size > artifactLimits.bytes) {
      report(t(value.size ? 'Dot.fileLimit' : 'Dot.emptyFile'));
      return;
    }
    if (isStillImage(type) && !acceptsImages(agent)) {
      report(t('Files.imageUnsupported'));
      show('unavailable');
      return;
    }
    if (
      isStillImage(type) &&
      (files?.filter((f) => attachments?.includes(f.id) && isStillImage(f.format)).length ?? 0) >=
        mediaLimits.visualCount
    ) {
      report(t('Files.tooManyImages'));
      return;
    }
    report(undefined);
    choose(value);
    close();
    focusInput();
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (locked || !textReady) return;
    if (document && !schedule && bypass !== text) {
      editDocument(document);
      return;
    }
    if (schedule && bypass !== text) {
      show('schedule');
      return;
    }
    if (!hasFiles && bypass !== text && destination) {
      show('intent');
      return;
    }
    if (!disabled) send(e);
  }
  function go(path: string) {
    close();
    open(path);
  }
  const heading =
    dialog === 'action'
      ? t(`Workspace.${area}`)
      : dialog === 'document'
        ? t('Files.requestDocument')
        : dialog === 'voice'
          ? t('Dot.dictate')
          : dialog === 'schedule'
            ? t('Dot.review')
            : dialog === 'unavailable'
              ? t('Dot.actions')
              : t('Dot.choose');
  return (
    <div className="w-full min-w-0">
      {textReady && !hasFiles && bypass !== text && !document && (schedule || destination) && (
        <div className="mb-1 flex flex-wrap items-center justify-center gap-1">
          {schedule ? (
            <Button variant="ghost" size="sm" onClick={() => ask(text)}>
              {t('Dot.ask')}
            </Button>
          ) : (
            destination && (
              <Button variant="ghost" size="sm" onClick={() => visit(destination)}>
                {destination.title}
                <ArrowUpRight />
              </Button>
            )
          )}
        </div>
      )}
      {document && bypass !== text && (
        <div className="flex flex-wrap justify-center gap-2">
          {schedule && (
            <Button type="button" size="sm" onClick={() => show('schedule')}>
              {t('Workflows.schedule')}
            </Button>
          )}
          <Button type="button" size="sm" variant="outline" onClick={() => editDocument(document)}>
            {t(schedule ? 'Dot.onceFile' : 'Files.requestDocument')} · {document.toUpperCase()}
          </Button>
        </div>
      )}
      <form className="composer min-w-0 p-2" onSubmit={submit}>
        <div aria-live="polite" aria-atomic="true">
          {[...fileNames, ...(file ? [{ id: 'local', name: file.name }] : [])].map((item) => (
            <div key={item.id} className="flex items-center gap-2 px-2 text-sm">
              <Paperclip aria-hidden="true" className="size-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate" dir="auto" title={item.name}>
                {item.name}
              </span>
              <Button
                type="button"
                className="size-11 shrink-0"
                aria-label={t('Files.detach', { file: item.name })}
                disabled={pending}
                size="icon"
                variant="ghost"
                onClick={() => {
                  if (item.id === 'local') choose?.();
                  else attach?.((attachments ?? []).filter((id) => id !== item.id));
                  report(undefined);
                  focusInput();
                }}
              >
                <X />
              </Button>
            </div>
          ))}
          {(file?.name.toLowerCase().endsWith('.pdf') ||
            fileNames.some((f) => f.name.toLowerCase().endsWith('.pdf'))) && (
            <p className="text-xs text-muted-foreground">{t('Dot.pdfExcerpt')}</p>
          )}
          {withoutMemory && (
            <Button variant="ghost" type="button" disabled={locked} onClick={() => changeMemory(false)}>
              {t('Dot.withoutMemory')} ×
            </Button>
          )}
          {format && (
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              className="min-h-11"
              aria-label={t('Files.noDocument') + ' · ' + format.toUpperCase()}
              onClick={() => {
                changeFormat();
                ask(text);
                focusInput();
              }}
            >
              {format.toUpperCase()} <X />
            </Button>
          )}
        </div>
        <div className="dot-input">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            disabled={pending}
            aria-label={t('Dot.actions')}
            title={t('Dot.attach')}
            className="bg-sidebar"
            onClick={() => {
              report(undefined);
              show('tools');
            }}
          >
            <Plus />
          </Button>
          <Textarea
            ref={input}
            rows={1}
            value={text}
            readOnly={pending}
            placeholder={t('Dot.message')}
            aria-label={t('Chat.prompt')}
            maxLength={limits.prompt}
            onPaste={(event) => {
              const list = event.clipboardData.files;
              if (!list.length || locked) return;
              event.preventDefault();
              if (!manage || !documents || !choose) show('unavailable');
              else if (file) report(t('Dot.pasteLimit'));
              else if (list.length !== 1) report(t('Dot.fileLimit'));
              else chooseFile(list[0]!);
            }}
            onChange={(event) => {
              write(event.target.value);
              ask('');
              report(undefined);
            }}
            onKeyDown={(event) => {
              if (
                event.key === 'Enter' &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing &&
                !event.repeat
              ) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
          />
          {stop ? (
            <Button
              type="button"
              aria-label={t('Chat.stop')}
              size="icon"
              disabled={pending}
              onClick={(e) => stop(e.currentTarget)}
            >
              <Square />
            </Button>
          ) : textReady ? (
            <Button
              type="submit"
              size="icon"
              aria-label={t('Chat.send')}
              disabled={locked || (disabled && !destination)}
            >
              <ArrowUp />
            </Button>
          ) : (
            <Button
              type="button"
              size="icon"
              aria-label={t('Dot.dictate')}
              disabled={locked}
              onClick={() => {
                report(undefined);
                show(manage && dictation ? 'voice' : 'unavailable');
              }}
            >
              <Mic />
            </Button>
          )}
        </div>
      </form>
      {hasFiles && agent.provider !== 'deterministic' && (
        <p className="mt-2 text-center text-sm text-muted-foreground">
          {t('Dot.share', { provider: t(`Agents.${agent.provider}`) })}
        </p>
      )}
      {disabled && <p className="p-2 text-center">{t('Workspace.unavailable')}</p>}
      {(error || invalid) && !dialog && (
        <p role="alert" className="p-2 text-center text-sm text-danger">
          {invalid ?? (error && t(`Errors.${error}`))}
        </p>
      )}
      <input
        type="file"
        ref={picker}
        hidden
        accept=".txt,.md,.csv,.json,.docx,.xlsx,.pptx,.pdf,.png,.jpg,.jpeg"
        onChange={(event) => {
          const next = event.target.files?.[0];
          event.target.value = '';
          if (next) chooseFile(next);
        }}
      />
      <ActionDialog
        busy={saving}
        external
        wide={dialog === 'action' && area === 'tasks'}
        open={!!dialog}
        onOpenChange={(v) => {
          if (!v) close();
        }}
        label={heading}
      >
        <div className="grid gap-3">
          {invalid && (
            <p role="alert" className="text-sm text-danger">
              {invalid}
            </p>
          )}
          {dialog === 'intent' && destination && (
            <>
              <Button type="button" onClick={() => visit(destination)}>
                {destination.title}
              </Button>
              <Button
                type="button"
                disabled={disabled}
                variant="outline"
                onClick={() => {
                  ask(text);
                  close();
                  requestAnimationFrame(() => input.current?.form?.requestSubmit());
                }}
              >
                {t('Dot.ask')}
              </Button>
            </>
          )}
          {dialog === 'action' && (
            <Actions
              area={area}
              text={text}
              agent={agent}
              models={models}
              files={files}
              conversation={conversation}
              project={project}
              documents={documents}
              go={go}
            />
          )}
          {dialog === 'document' && (
            <>
              <DocumentChoice
                value={draftFormat}
                change={setDraftFormat}
                disabled={locked}
                demo={agent.provider === 'deterministic'}
              />
              {files && attach && attachments && !file && (
                <AttachmentPicker
                  files={files}
                  images={acceptsImages(agent)}
                  selected={draftFiles}
                  change={setDraftFiles}
                  disabled={locked}
                />
              )}
              <Button
                type="button"
                onClick={() => {
                  changeFormat(draftFormat);
                  if (!file) attach?.(draftFiles);
                  ask(text);
                  close();
                  focusInput();
                }}
              >
                {t('Focus.apply')}
              </Button>
            </>
          )}
          {dialog === 'tools' && (
            <>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 whitespace-normal"
                disabled={locked}
                onClick={() =>
                  documents && manage && choose ? picker.current?.click() : show('unavailable')
                }
              >
                <Paperclip />
                {t(file ? 'Dot.replace' : 'Dot.attach')}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={locked}
                onClick={() => show(manage && dictation ? 'voice' : 'unavailable')}
              >
                <Mic />
                {t('Dot.dictate')}
              </Button>
              {manage && community && <ChatLimits agentId={agent.id} projectId={project} go={go} />}
              <MemoryChoice withoutMemory={withoutMemory} changeMemory={changeMemory} disabled={locked}>
                {manage && (
                  <Button type="button" variant="ghost" onClick={() => go('/workspace/practice')}>
                    {t('Workspace.practice')}
                  </Button>
                )}
                {project && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => go('/workspace/projects/' + project + '#project-knowledge')}
                  >
                    {t('Workspace.projects')}
                  </Button>
                )}
              </MemoryChoice>
              {textReady && !hasFiles && manage && (
                <Button type="button" variant="outline" onClick={() => show('schedule')}>
                  <CalendarClock />
                  {t('Workflows.schedule')}
                </Button>
              )}
              {documents && (
                <Button type="button" variant="outline" onClick={() => editDocument(format)}>
                  {t('Files.options')}
                </Button>
              )}
              {extra}
              <Button type="button" variant="ghost" onClick={() => show('areas')}>
                {t('Dot.actions')}
              </Button>
            </>
          )}
          {dialog === 'areas' && desktop && <DesktopMenu />}
          {dialog === 'areas' &&
            choices.map((choice) => (
              <Button
                type="button"
                key={choice.href}
                variant="ghost"
                className="h-auto min-h-11 justify-between whitespace-normal"
                onClick={() => visit(choice)}
              >
                {choice.title}
                <ArrowUpRight />
              </Button>
            ))}
          {dialog === 'schedule' && (
            <Schedule
              wait={wait}
              pending={saving}
              scopeKey={scopeKey}
              previous={repeat}
              project={project}
              agent={agent}
              zone={zone}
              text={text}
              close={close}
            />
          )}
          {dialog === 'voice' && (
            <>
              <p className="text-sm">{t('Dot.voiceConsent')}</p>
              <VoiceCapture
                disabled={locked}
                onTranscript={(transcript) => {
                  const value = [text.trim(), transcript.trim()].filter(Boolean).join(' ');
                  if (value.length > limits.prompt) {
                    report(t('Errors.invalid'));
                    return;
                  }
                  write(value);
                  close();
                  focusInput();
                }}
              />
            </>
          )}
          {dialog === 'unavailable' && (
            <>
              <p>{t('Dot.unavailable')}</p>
              {manage && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => go('/workspace/settings?section=models')}
                >
                  {t('Settings.providerAccess')}
                </Button>
              )}
              <Button type="button" onClick={close}>
                {t('Dot.continue')}
              </Button>
            </>
          )}
        </div>
      </ActionDialog>
    </div>
  );
}
