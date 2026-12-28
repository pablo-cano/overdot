'use client';
import {LocalDraft} from './local-draft';
import { TurnCost } from './dot/consumption';
import { Recall } from './tasks/lessons';
import { useDotView } from './dot/view';
import { DotHistory } from './dot/sidebar';
import { DotComposer } from './dot/composer';
import { MemoryChoice } from './dot/memory';
import { Personalize } from './dot/personalize';
import { upload } from './dot/uploads';
import { ProposedSteps } from './proposed-steps';
import { ChatPlan } from './chat-plan';
import {ChatDrafts} from './from-chat';

import { ArrowDown, ArrowLeft, ArrowUp, ChevronRight, ChevronUp, FolderOpen, Globe, Hash, ListTodo, Mic, Network, PanelRight, Paperclip, Pin, Radio, Square } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { acceptsImages, type ApiError, type ArtifactMetadata, type DocumentFormat, type OpenAIModel, type RealtimeModel, type TaskSummary, type TurnSnapshot, isActive, limits, promptSchema, turnSnapshotSchema } from '@overdot/core';
import { post } from '@/lib/http-client';
import { readTurnStream } from '@/lib/turn-stream';
import { cn } from '@/lib/utils';
import { Memberships,type Membership } from './memberships';
import { AgentAvatar } from './agent-avatar';
import { ActivityAvatar, useThreadActivity } from './agent-activity';
import { AssistantText } from './assistant-text';
import { ConversationInspection, type Inspection, InspectorSurface, type InspectorTab } from './conversation-inspector';
import { useInlineInspector, useTranscriptViewport } from './conversation-viewport';
import { AttachmentPicker, DocumentChoice } from './files/file-controls';
import { Evidence } from './files/evidence';
import { FileShelf } from './files/file-shelf';
import { RealtimeVoice } from './files/realtime-voice';
import { SpeakReply, VoiceCapture } from './files/voice';
import { LocalTimestamp } from './local-timestamp';
import type { AgentOption } from './new-conversation';
import { ResearchConsent } from './research-consent';
import { taskFailureKeys } from './tasks/status';
import { TaskForm } from './tasks/task-form';
import { Button } from './ui/button';
import { AnswerStory } from './visual/answer-story';
import { submitWithShortcut } from './composer-shortcut';
import { Label, Textarea } from './ui/fields';
import { useWorkspaceDraft, useWorkspaceSession } from './workspace-session';

function Turn({ turn, agent, model, timeZone, documents, inspect,files,showFiles }: {
  files:ArtifactMetadata[];showFiles:(button:HTMLButtonElement)=>void;
  turn: TurnSnapshot; agent: string; model: AgentOption; timeZone?: string; documents: boolean; inspect: (tab: InspectorTab, button: HTMLButtonElement) => void;
}) {
  const t = useTranslations();
  const {simple,manage,community,open}=useDotView();
  return (
    <li id={`turn-${turn.id}`} tabIndex={-1} aria-label={t('StudioChat.turn')} className="space-y-4 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring" data-turn-state={turn.state}>
      <div className="ml-auto max-w-[94%] rounded-xl rounded-tr-sm bg-primary px-3 py-2.5 text-primary-foreground sm:max-w-[85%] sm:px-4">
        {!simple&&<p className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-xs text-primary-foreground/75">
          <span className="font-semibold text-primary-foreground">{t('Chat.you')}</span>
          <LocalTimestamp value={turn.createdAt} configuredTimeZone={timeZone} />
        </p>}
        {simple&&documents&&turn.attachmentIds?.map(id=>{
          const file=files.find(item=>item.id===id);
          return file?<button key={id} type="button" className="flex min-h-11 max-w-full items-center gap-2 text-sm underline underline-offset-4" onClick={event=>showFiles(event.currentTarget)}>
            <Paperclip aria-hidden="true" className="size-4 shrink-0"/><span className="min-w-0 truncate" dir="auto">{file.filename}</span>
          </button>:null;
        })}
        <p dir="auto" className="mt-1.5 text-sm leading-6 whitespace-pre-wrap [overflow-wrap:anywhere]">{turn.prompt}</p>
      </div>
      <div className={simple?"w-fit max-w-[94%] rounded-2xl rounded-tl-sm bg-sidebar px-4 py-2 sm:max-w-[85%]":"grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2 sm:gap-3.5"}>
        {!simple&&<AgentAvatar agentId={model.id} appearance={model.appearance} className="size-8 sm:size-9" />}
        <div className="min-w-0 pt-1">
          <p dir="auto" className={simple?"sr-only":"text-sm font-semibold [overflow-wrap:anywhere]"}>{simple?model.name??'Dot':agent}</p>
          {turn.voiceModel && <p className="mt-1 text-xs text-muted-foreground">{t('Chat.transcriptSource', { model: turn.voiceModel })}</p>}
          {!simple&&turn.wordCount !== null && (
            <p className="mt-2 inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-muted-foreground">
              <Hash className="size-3.5 text-brand-accent" aria-hidden="true" /><span className="font-semibold text-foreground">{t('Chat.tool')}</span><ChevronRight className="size-3" aria-hidden="true" />{t('Chat.words', { count: turn.wordCount })}
            </p>
          )}
          {turn.reply && <div className={simple?"text-base":"mt-2.5"}><AssistantText text={turn.reply} />{!simple&&turn.state === 'completed' && <SpeakReply text={turn.reply} />}</div>}
          {turn.withoutMemory ? <p className="mt-2 text-sm text-muted-foreground">{t('Dot.withoutMemory')}</p> : simple && <Recall items={turn.recall}/>}
          {documents && turn.documentPages?.map(source=>{
            const file=files.find(f=>f.id===source.id);
            return file?<details key={source.id} className="mt-2 text-sm [overflow-wrap:anywhere]">
              <summary className="cursor-pointer py-2">{file.filename} · {t('Dot.extractPages')} {source.pages.join(', ')}</summary>
              <p>{t('Dot.pdfExcerpt')}</p>
              <Evidence source={source} subject={turn.id}/>
              {!!source.unreadable.length&&<p>{t('Dot.noTextPages')} {source.unreadable.join(', ')}</p>}
              {!!source.omitted.length&&<p>{t('Dot.omittedPages')} {source.omitted.join(', ')}</p>}
              {!!source.ocrPages.length&&<p>OCR · {source.ocrPages.join(', ')}</p>}
              <Button type="button" variant="ghost" onClick={e=>showFiles(e.currentTarget)}>{t('Files.deliverables')}</Button>
            </details>:null;
          })}
          {!simple&&turn.reply && turn.state==='completed' && !turn.stopped && <AnswerStory id={turn.id} prompt={turn.prompt} reply={turn.reply}/>}
          {(!simple||turn.state!=='completed'||turn.stopped)&&<p role="status" className={turn.state === 'failed' && !turn.stopped ? 'mt-2 text-sm text-danger' : 'mt-2 text-xs text-muted-foreground'}>{turn.stopped ? t('Chat.stopped') : turn.failure ? t(`Tasks.failure.${taskFailureKeys[turn.failure]}`) : t(`Chat.${turn.state}`)}</p>}
          {turn.failure&&!turn.stopped&&turn.state==='failed'&&<div className="mt-2 text-sm">
            {turn.failure==='execution_budget'&&<>
              <p>{t('Dot.checkBudget')}</p>
              {manage&&community&&<Button type="button" variant="outline" className="mt-2" onClick={()=>open('/workspace/settings/consumption?agent='+model.id)}>{t('Consumption.title')}</Button>}
            </>}
            {['interrupted','deadline','provider_unavailable','execution_error','provider_error'].includes(turn.failure)&&<p>{t('Dot.checkResult')}</p>}
            {['output_limit','empty_output'].includes(turn.failure)&&<p>{t('Dot.shorten')}</p>}
          </div>}
          {(!simple||turn.state==='failed'||!turn.reply)&&!isActive(turn.state)&&<TurnCost turn={turn}/>}
          {simple&&turn.reply&&turn.state==='completed'&&<details className="mt-2">
            <summary className="w-fit cursor-pointer py-2 text-sm text-muted-foreground">{t('Dot.actions')}</summary>
            <TurnCost turn={turn}/>
            <SpeakReply text={turn.reply}/>
            {!turn.stopped&&<AnswerStory id={turn.id} prompt={turn.prompt} reply={turn.reply}/>}
            {documents&&<Button type="button" variant="ghost" onClick={e=>inspect('files',e.currentTarget)}><Paperclip/>{t('Files.deliverables')}</Button>}
          </details>}
          <div className="mt-1 flex flex-wrap gap-1">
            {!simple&&documents && !isActive(turn.state) && <Button type="button" size="sm" variant="ghost" onClick={(event) => inspect('files', event.currentTarget)}><Paperclip aria-hidden="true" />{t('Files.deliverables')}</Button>}
            {turn.search && <Button type="button" size="sm" variant="ghost" onClick={(event) => inspect('sources', event.currentTarget)}><Globe aria-hidden="true" />{t('StudioChat.tabs.sources')}</Button>}
          </div>
          {!simple&&!isActive(turn.state) && (
            <footer className="mt-2 grid justify-items-end gap-1 text-right text-xs leading-5 text-muted-foreground tabular-nums">
              {turn.finishedAt && <LocalTimestamp value={turn.finishedAt} configuredTimeZone={timeZone} />}
              <p className="flex w-full flex-wrap items-baseline justify-end gap-x-3">
                <span>{t('Exchange.input')} <strong className="font-medium text-foreground">{turn.usage?.inputTokens ?? '—'}</strong></span>
                <span>{t('Exchange.output')} <strong className="font-medium text-foreground">{turn.usage?.outputTokens ?? '—'}</strong></span>
                {!!turn.modelRequests && <span>{t('Collaboration.modelRequests', { count: turn.modelRequests })}</span>}
              </p>
            </footer>
          )}
        </div>
      </div>
    </li>
  );
}

type ReplyRequest = { withoutMemory?:boolean; id: string; prompt: string; searchWeb: boolean; attachmentIds: string[]; documentFormat?: DocumentFormat };
type ReplyDraft = { withoutMemory?:boolean; local?:File; uploadId?:string; prompt: string; searchWeb: boolean; attachments: string[]; format?: DocumentFormat; attempted?: ReplyRequest };
const emptyDraft: ReplyDraft = { prompt: '', searchWeb: false, attachments: [] };
const inspectorId = 'conversation-inspector';
type Option = 'files' | 'dictation' | 'live' | 'search';

export function Conversation({ personal,id, title, initial, agent, before, olderThan, composerDisabled, manage, configuredTimeZone, allowSearch, memberships,project, documents, initialFiles, projectFiles, models, model, transcription, dictation, realtime, linked }: {
  id: string;
  title: string;
  initial: TurnSnapshot[];
  personal:boolean;
  agent: string;
  before?: string;
  olderThan?: string;
  composerDisabled: boolean;
  manage: boolean;
  configuredTimeZone?: string;
  allowSearch: boolean;
  memberships:Membership[];
  project?: { id: string; name: string; includeKnowledge: boolean };
  documents: boolean;
  initialFiles: ArtifactMetadata[];
  projectFiles: ArtifactMetadata[];
  models: readonly OpenAIModel[];
  model: AgentOption;
  transcription: boolean;
  dictation:boolean;
  realtime: readonly RealtimeModel[];
  linked: TaskSummary[];
}) {
  const t = useTranslations();
  const router = useRouter();
  const {simple,refreshThreads}=useDotView();
  const desktopInspector = useInlineInspector();
  const { pins, togglePin } = useWorkspaceSession();
  const pinned = pins.some((pin) => pin.id === id);
  const { viewport, content, atTail, record, latest, reveal } = useTranscriptViewport(`thread:${id}:${before ?? 'latest'}`, !before);
  const [voiceActive, setVoiceActive] = useState(false);
  const [recordingBusy, setRecordingBusy] = useState(false);
  const [turns, setTurns] = useState(initial);
  const [files, setFiles] = useState(initialFiles);
  const [options, setOptions] = useState<Option>();
  const [draft, updateDraft] = useWorkspaceDraft(`reply:${id}`, emptyDraft);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const origin = useRef<HTMLElement | null>(null);
  const jumpTarget = useRef<HTMLElement | null>(null);
  const [selection, select] = useState<Inspection>({ tab: documents ? 'files' : 'activity' });
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [error, setError] = useState<ApiError>();
  const [pending, setPending] = useState(false);
  const mutation = useRef(false);
  const [interruption, setInterruption] = useState<{ id: string; manual: boolean }>();
  const [reconnection, setReconnection] = useState(0);
  const activeId = before ? undefined : turns.find((turn) => isActive(turn.state))?.id;
  const wasActive=useRef(false);
  useEffect(()=>{
    if(wasActive.current&&!activeId)refreshThreads();
    wasActive.current=!!activeId;
  },[activeId,refreshThreads]);
  useThreadActivity(id, model.id, !!activeId || voiceActive, !!before);
  const href = `/workspace/conversations/${id}`;
  const path = `/api/conversations/${id}/turns`;
  const choices = [...files.filter((file) => !file.turnId), ...projectFiles.filter((file) => !file.conversationId && !file.turnId)];
  const attachments = draft.attachments.filter((fileId) => choices.some((file) => file.id === fileId));
  const searchWeb = allowSearch && draft.searchWeb;
  const snapshotInterruption = interruption?.id === activeId ? interruption : undefined;
  const locked = pending || !!activeId || voiceActive || recordingBusy;
  const previous = draft.withoutMemory || turns.at(-1)?.withoutMemory ? undefined : turns.at(-1);
  const recentPrompts = previous ? turns.filter(turn=>!turn.withoutMemory).slice(-3).map(turn=>turn.prompt) : [];

  function openInspector(next: Inspection, button: HTMLElement) {
    origin.current = button;
    select(next);
    setInspectorOpen(true);
    if (desktopInspector) window.requestAnimationFrame(() => document.getElementById(`${inspectorId}-title`)?.focus({ preventScroll: true }));
  }

  function inspectorClosed() {
    const turn = jumpTarget.current;
    jumpTarget.current = null;
    if (turn?.isConnected) { reveal(turn); return; }
    const last = origin.current;
    (last?.isConnected ? last : trigger.current)?.focus({ preventScroll: true });
  }

  function closeInspector() {
    setInspectorOpen(false);
    if (desktopInspector) window.requestAnimationFrame(inspectorClosed);
  }

  function showTurn(turn: TurnSnapshot) {
    jumpTarget.current = document.getElementById(`turn-${turn.id}`);
    closeInspector();
  }

  useEffect(() => {
    if (!activeId) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function watch(turnId: string) {
      for (let attempt = 0; attempt < 6 && !signal.aborted; attempt++) {
        try {
          const complete = await readTurnStream(`${path}/${turnId}/events`, turnId, signal, (snapshot) => {
            if (signal.aborted) return;
            setInterruption((current) => current?.id === turnId ? undefined : current);
            setTurns((current) => current.map((turn) => turn.id === snapshot.id && isActive(turn.state) ? snapshot : turn));
          });
          if (complete) return;
        } catch { if (signal.aborted) return; }
        if (signal.aborted) return;
        setInterruption({ id: turnId, manual: false });
        await new Promise((resolve) => window.setTimeout(resolve, 450));
      }
      if (!signal.aborted) setInterruption({ id: turnId, manual: true });
    }
    void watch(activeId);
    return () => controller.abort();
  }, [activeId, path, reconnection]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mutation.current || activeId || composerDisabled || voiceActive || recordingBusy) return;
    const text = promptSchema.safeParse(draft.prompt);
    if (!text.success) { setError('invalid'); return; }
    if(!searchWeb&&attachments.length!==draft.attachments.length){setError('notFound');return;}
    let selected=attachments;
    if(draft.local){
      if(searchWeb||!documents||!manage){setError('forbidden');return;}
      mutation.current=true;setPending(true);setError(undefined);
      const requestId=draft.uploadId ?? crypto.randomUUID();
      updateDraft(current=>({...current,uploadId:requestId}));
      const stored=await upload(draft.local,{conversationId:id,requestId});
      mutation.current=false;
      if(!stored.data||!('filename' in stored.data)){setPending(false);setError(stored.error??'unexpected');return;}
      const uploaded=stored.data;
      setFiles(previous=>[uploaded,...previous.filter(f=>f.id!==uploaded.id)]);
      selected=[...attachments,uploaded.id];
      updateDraft(current=>({...current,local:undefined,uploadId:undefined,attachments:selected}));
    }
    const input = { withoutMemory:draft.withoutMemory, prompt: text.data, searchWeb, attachmentIds: searchWeb ? [] : selected, documentFormat: documents ? draft.format : undefined };
    const prior = draft.attempted;
    const request = prior && !!prior.withoutMemory===!!input.withoutMemory && prior.prompt === input.prompt && prior.searchWeb === input.searchWeb && prior.documentFormat === input.documentFormat
      && JSON.stringify(prior.attachmentIds) === JSON.stringify(input.attachmentIds) ? prior : { ...input, id: crypto.randomUUID() };
    updateDraft((current) => ({ ...current, attempted: request }));
    setError(undefined);
    mutation.current = true;
    setPending(true);
    const result = await post(path, request, turnSnapshotSchema);
    mutation.current = false;
    setPending(false);
    if ('error' in result) { setError(result.error); return; }
    updateDraft((current) => current.attempted === request && current.prompt === draft.prompt ? emptyDraft : current);
    setOptions(undefined);
    latest();
    setTurns((current) => current.some((turn) => turn.id === result.data.id) ? current.map((turn) => turn.id === result.data.id ? result.data : turn) : [...current, result.data]);
  }

  async function stop(button: HTMLButtonElement) {
    if (!activeId || mutation.current) return;
    mutation.current = true;
    setPending(true); setError(undefined);
    const result = await post(`${path}/${activeId}/stop`, {}, turnSnapshotSchema);
    mutation.current = false;
    setPending(false);
    if ('error' in result) setError(result.error);
    else {
      if (document.activeElement === button || document.activeElement === document.body) textarea.current?.focus({ preventScroll: true });
      setTurns((current) => current.map((turn) => turn.id === result.data.id ? result.data : turn));
    }
  }

  function addTranscript(text: string) {
    updateDraft((current) => ({ ...current, prompt: [current.prompt.trim(), text].filter(Boolean).join('\n\n').slice(0, limits.prompt) }));
    origin.current = textarea.current;
    closeInspector();
  }

  function savedVoice(turnId: string) {
    void fetch(`/api/conversations/${id}`, { cache: 'no-store' }).then(async (response) => {
      if (!response.ok) return;
      const turn = (await response.json() as { turns?: unknown[] }).turns?.map((row) => turnSnapshotSchema.safeParse(row).data).find((row) => row?.id === turnId);
      if (turn) setTurns((current) => current.some((row) => row.id === turnId) ? current : [...current, turn]);
    }).catch(() => undefined).finally(() => router.refresh());
  }

  function option(label: string, value: Option, Icon: typeof Mic) {
    const expanded = options === value;
    return <Button key={value} type="button" size="sm" variant={expanded ? 'outline' : 'ghost'} className="h-10 gap-1.5 px-2 sm:h-9"
      aria-label={label} title={label} aria-expanded={expanded} aria-controls={expanded ? 'reply-options' : undefined}
      disabled={recordingBusy || voiceActive} onClick={() => setOptions(expanded ? undefined : value)}>
      <Icon aria-hidden="true" /><span className={value === 'dictation' || value === 'live' ? 'text-xs sm:text-sm' : 'hidden min-[560px]:inline'}>{label}</span>
    </Button>;
  }

  return (
    <div className={cn('studio-chat grid min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)]', inspectorOpen && desktopInspector && 'grid-cols-[minmax(0,1fr)_clamp(19rem,27vw,25rem)]')}>
      <div className="grid min-h-0 min-w-0 grid-rows-[auto_minmax(0,1fr)_auto]">
        <header className="flex min-w-0 items-center gap-1.5 border-b bg-background px-2.5 py-2 sm:gap-2.5 sm:px-5">
          {simple?<>
            <Personalize agent={model} small/>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-base font-semibold" dir="auto">{model.name??'Dot'}</h1>
              {project&&<p className="truncate text-sm text-muted-foreground">{project.name}</p>}
            </div>
            <DotHistory id={model.id}/>
            <Button type="button" size="icon" variant="ghost" ref={trigger} aria-label={t('StudioChat.inspector')}
              onClick={e=>inspectorOpen?closeInspector():openInspector(selection,e.currentTarget)}><PanelRight/></Button>
          </>:<>
          <ActivityAvatar agentId={model.id} appearance={model.appearance} className="size-9 sm:size-10" />
          <div className="min-w-0 flex-1">
            <h1 title={title} dir="auto" className="line-clamp-2 text-base leading-tight font-semibold [overflow-wrap:anywhere] sm:text-lg">{title}</h1>
            <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 pt-1 text-xs text-muted-foreground">
              <span dir="auto" className="max-w-full truncate" title={agent}>{agent}</span>
              <Link prefetch={false} className="inline-flex items-center gap-1 underline underline-offset-2" href={`/workspace/map?chat=${id}`}>
                <Network className="size-3" aria-hidden="true" />{t('Workspace.map')}
              </Link>
              <Memberships name={agent} projects={memberships.filter(p=>p.id!==project?.id)}/>
              {project && <Link title={project.name} href={`/workspace/projects/${project.id}`} className="inline-flex max-w-full min-w-0 items-center gap-1 font-medium text-brand-accent underline underline-offset-2">
                <FolderOpen aria-hidden="true" className="size-3 shrink-0" /><span dir="auto" className="truncate">{project.name}</span>
              </Link>}
            </p>
          </div>
          <div className="flex shrink-0 items-center">
            <Button type="button" variant={pinned ? 'outline' : 'ghost'} size="icon" className="size-11 min-[760px]:size-9" aria-label={t('Workspace.pinConversation')} title={t('Workspace.pinConversation')} aria-pressed={pinned}
              onClick={() => togglePin({ id, title })}><Pin aria-hidden="true" /></Button>
            <Button type="button" variant="ghost" size="icon" className="size-11 min-[760px]:size-9" aria-label={t('Collaboration.conversationTasks')} title={t('Collaboration.conversationTasks')}
              onClick={(event) => openInspector({ tab: 'activity' }, event.currentTarget)}><ListTodo aria-hidden="true" /></Button>
            <Button ref={trigger} type="button" variant={inspectorOpen ? 'outline' : 'ghost'} size="icon" className="size-11 min-[760px]:size-9" aria-label={t('StudioChat.inspector')} title={t('StudioChat.inspector')}
              aria-expanded={inspectorOpen} aria-controls={inspectorOpen ? inspectorId : undefined} aria-haspopup={desktopInspector ? undefined : 'dialog'}
              onClick={(event) => inspectorOpen ? closeInspector() : openInspector(selection, event.currentTarget)}><PanelRight aria-hidden="true" /></Button>
          </div>
          </>}
        </header>
        <div ref={viewport} onScroll={record} role="region" aria-label={t('Chat.transcript')} tabIndex={0} className="min-h-0 min-w-0 overflow-y-auto overscroll-contain focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
          <div className="mx-auto max-w-187 px-3.5 py-5 sm:px-7 sm:py-7">
            {(olderThan || before) && <div className="mb-5 flex flex-wrap gap-2">
              {olderThan && <Button asChild size="sm" variant="outline"><Link href={`${href}?before=${olderThan}`}><ChevronUp aria-hidden="true" />{t('Chat.earlier')}</Link></Button>}
              {before && <Button asChild size="sm" variant="outline"><Link href={href}><ArrowLeft aria-hidden="true" />{t('Chat.latest')}</Link></Button>}
            </div>}
            <ol ref={content} className="grid gap-8 pb-1">
              {turns.map((turn) => <Turn key={turn.id} turn={turn} files={choices} showFiles={button=>openInspector({tab:'files'},button)} agent={agent} model={model} timeZone={configuredTimeZone} documents={documents}
                inspect={(tab, button) => openInspector({ tab, turnId: turn.id }, button)} />)}
            </ol>
            {!simple&&personal&&!before&&!composerDisabled&&<ProposedSteps conversationId={id} agent={model.id} prompt={previous?.prompt??''}/>}
            {!simple&&!before && <ChatPlan id={id} turns={turns} linked={linked}
              inspect={(turnId,button)=>openInspector({tab:'activity',turnId},button)}/>}
          </div>
        </div>
        <div className="min-w-0 bg-background px-2.5 pb-[max(.625rem,env(safe-area-inset-bottom))] sm:px-5">
          <div className="mx-auto grid max-w-178 gap-1">
            {!atTail && <div className="flex justify-center"><Button type="button" size="sm" variant="outline" className="h-8" onClick={latest}><ArrowDown aria-hidden="true" />{t('StudioChat.latest')}</Button></div>}
            {snapshotInterruption && <div role="status" className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>{t(snapshotInterruption.manual ? 'Chat.streamLost' : 'StudioChat.reconnecting')}</span>{snapshotInterruption.manual && <Button type="button" size="sm" variant="outline" onClick={() => { setInterruption(undefined); setReconnection((value) => value + 1); }}>{t('Chat.reconnect')}</Button>}
            </div>}
            {!before&&!composerDisabled&&<LocalDraft slot={'reply:'+id} value={draft.prompt} disabled={locked} restore={value=>{
              if(value.length>limits.prompt)return false;
              updateDraft(d=>({...d,prompt:value}));return true;
            }}/>}
            {!before&&simple&&<>
              <DotComposer withoutMemory={draft.withoutMemory} changeMemory={withoutMemory=>updateDraft(d=>({...d,withoutMemory}))} models={models} previous={previous?.prompt} conversation={id} files={choices} format={draft.format} changeFormat={format=>updateDraft(d=>({...d,format}))}
                attachments={attachments} attach={attachments=>updateDraft(d=>({...d,attachments}))} agent={model} scopeKey={'reply:'+id} project={project?.id} zone={configuredTimeZone} input={textarea} text={draft.prompt}
                write={value=>updateDraft(d=>({...d,prompt:value}))} send={send} locked={locked} pending={pending} error={error}
                stop={manage&&activeId?stop:undefined} disabled={composerDisabled} documents={documents&&!searchWeb} dictation={dictation} file={draft.local}
                choose={attachments.length>=3?undefined:local=>updateDraft(d=>({...d,local,uploadId:undefined}))}
                extra={<>
                  {!composerDisabled&&<ChatDrafts omitSchedule={!!draft.prompt.trim()} messages={recentPrompts} reply={previous?.reply??''} ask={addTranscript} draft={draft.prompt} model={model} models={models} zone={configuredTimeZone}/>}
                  {!!realtime.length&&<RealtimeVoice conversationId={id} models={realtime} disabled={pending||!!activeId||recordingBusy} onActive={setVoiceActive} onSaved={savedVoice}/>}
                  {allowSearch&&!draft.local&&!attachments.length&&<ResearchConsent checked={searchWeb} onChange={value=>updateDraft(current=>({...current,searchWeb:value}))} disabled={locked}/>}
                </>}/>
              {searchWeb&&<Button variant="ghost" onClick={()=>updateDraft(d=>({...d,searchWeb:false}))}>{t('StudioChat.searchSelected')} ×</Button>}
              {draft.format&&<Button variant="ghost" onClick={()=>updateDraft(d=>({...d,format:undefined}))}>{draft.format.toUpperCase()} ×</Button>}
            </>}
            {!simple&&!before&&!composerDisabled&&<ChatDrafts messages={recentPrompts} reply={previous?.state==='completed' ? previous.reply:''} ask={addTranscript} draft={draft.prompt} model={model} models={models} zone={configuredTimeZone}/>}
            {!simple&&!before && <form noValidate onSubmit={send} className="min-w-0 composer p-1.5 sm:p-2">
              {composerDisabled ? <p className="px-2 pt-1 text-sm text-danger">{t('Workspace.unavailable')}</p> : <>
                {draft.local&&<Button variant="ghost" type="button" className="max-w-full" disabled={pending} onClick={()=>updateDraft(d=>({...d,local:undefined}))}><span className="truncate">{draft.local.name}</span> ×</Button>}
                <Label htmlFor="reply-prompt" className="sr-only">{t('Chat.prompt')}</Label>
                <Textarea id="reply-prompt" ref={textarea} value={draft.prompt} readOnly={pending} onChange={(event) => updateDraft((current) => ({ ...current, prompt: event.target.value }))}
                  required onKeyDown={submitWithShortcut} aria-keyshortcuts="Control+Enter Meta+Enter" maxLength={limits.prompt} placeholder={t('Chat.placeholder')} className="max-h-28 min-h-13 resize-y border-transparent bg-transparent shadow-none sm:min-h-16" />
                {options && <div id="reply-options" className="grid max-h-[34dvh] min-w-0 gap-2 overflow-auto overscroll-contain p-1.5">
                  {options === 'files' && <>
                    <Button type="button" variant="outline" size="sm" className="w-fit max-w-full whitespace-normal" onClick={(event) => openInspector({ tab: 'files' }, event.currentTarget)}>{t('StudioChat.manageFiles')}</Button>
                    <DocumentChoice value={draft.format} change={(format) => updateDraft((current) => ({ ...current, format }))} disabled={pending || !!activeId} demo={model.provider === 'deterministic'} />
                    {!searchWeb && <AttachmentPicker files={choices} images={acceptsImages(model)} selected={attachments} change={(next) => updateDraft((current) => ({ ...current, attachments: next }))} disabled={pending || !!activeId} />}
                  </>}
                  {options === 'search' && <ResearchConsent checked={searchWeb} onChange={(value) => updateDraft((current) => ({ ...current, searchWeb: value, attachments: [] }))} disabled={locked} />}
                  {options === 'dictation' && <VoiceCapture conversationId={id} disabled={pending || !!activeId || voiceActive} onBusy={setRecordingBusy} onStored={(file) => setFiles((current) => [file, ...current])} />}
                  {options === 'live' && <RealtimeVoice conversationId={id} models={realtime} disabled={pending || !!activeId || recordingBusy} onActive={setVoiceActive} onSaved={savedVoice} />}
                </div>}
              </>}
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t px-0.5 pt-1">
                <div className="flex min-w-0 flex-wrap items-center">
                  {!composerDisabled && <>
                    <MemoryChoice withoutMemory={draft.withoutMemory} disabled={locked} changeMemory={withoutMemory=>updateDraft(d=>({...d,withoutMemory}))}/>
                    {documents && option(t('Files.options'), 'files', Paperclip)}
                    {documents && manage && option(t('Media.voice'), 'dictation', Mic)}
                    {realtime.length > 0 && option(t('StudioChat.liveVoice'), 'live', Radio)}
                    {!draft.local&&allowSearch && option(t('StudioChat.searchOption'), 'search', Globe)}
                  </>}
                </div>
                {manage && activeId ? <Button type="button" variant="outline" size="sm" className="ml-auto min-h-11 sm:min-h-9" disabled={pending} onClick={(event) => void stop(event.currentTarget)}><Square aria-hidden="true" />{t('Chat.stop')}</Button>
                  : !composerDisabled && <Button type="submit" size="sm" title={t('Chat.shortcut')} className="ml-auto min-h-11 rounded-full sm:min-h-9" disabled={locked || !draft.prompt.trim()}>{t(pending ? 'Chat.sending' : 'Chat.send')} <ArrowUp aria-hidden="true" /></Button>}
              </div>
              <p className="px-1 pt-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">{t('StudioChat.nextModel')} <bdi>{t(`Agents.${model.provider}`)}{model.model ? ` · ${model.model}` : ''}{model.reasoningEffort && model.reasoningEffort !== 'none' ? ` · ${t(`Models.effort.${model.reasoningEffort}`)}` : ''}</bdi></p>
              {(attachments.length > 0 || draft.format || searchWeb) && <p className="px-1 pt-1 text-xs font-medium text-foreground [overflow-wrap:anywhere]">
                {[attachments.length ? t('StudioChat.selectedFiles', { count: attachments.length }) : '', draft.format ? t(`Files.format.${draft.format}`) : '', searchWeb ? t('StudioChat.searchSelected') : ''].filter(Boolean).join(' · ')}
              </p>}
              {error && <p role="alert" className="px-1 pt-1 text-sm text-danger">{t(`Errors.${error}`)}</p>}
            </form>}
          </div>
        </div>
      </div>
      <InspectorSurface id={inspectorId} desktop={desktopInspector} open={inspectorOpen} onClose={closeInspector} onClosed={inspectorClosed}>
        {inspectorOpen && <ConversationInspection selection={selection} select={select} jump={showTurn} turns={turns} files={choices} manage={manage} documents={documents}
          project={project} timeZone={configuredTimeZone} linked={linked}
          shelf={<FileShelf scope={{ conversationId: id }} files={files.filter((file) => !file.turnId)} change={setFiles} manage={manage && !before} allowUpload={!before}
            transcription={transcription} onTranscript={!before && !composerDisabled ? addTranscript : undefined} />}
          taskForm={!before && !composerDisabled && <TaskForm agents={[model]} models={models} projectId={project?.id} conversationId={id}
            voiceDrafts={turns.flatMap((turn) => turn.voiceModel ? [{ id: turn.id, text: turn.prompt }] : []).toReversed().slice(0, 12)} documents={documents} files={choices} />} />}
      </InspectorSurface>
    </div>
  );
}
