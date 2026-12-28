'use client';
import {PrepareMessage} from './welcome/first-goal';
import {LocalDraft} from './local-draft';

import { ArrowUp, CornerDownRight, Paperclip } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type FormEvent, useRef, useState } from 'react';
import {
  acceptsImages,
  type ApiError,
  limits,
  permitsModel,
  promptSchema,
  type ArtifactMetadata,
  type DocumentFormat,
  resourceIdSchema,
  type AgentModel,
  type OpenAIModel,
} from '@overdot/core';
import type { AgentAppearance } from '@overdot/core/appearance';
import { post } from '@/lib/http-client';
import { ActionDialog } from './ui/action-dialog';
import { AgentAvatar } from './agent-avatar';
import { AttachmentPicker, DocumentChoice } from './files/file-controls';
import { ResearchConsent } from './research-consent';
import { KnowledgeConsent } from './projects/knowledge-consent';
import { Button } from './ui/button';
import { submitWithShortcut } from './composer-shortcut';
import { Label, Textarea } from './ui/fields';
import { SearchChoice } from './ui/choice';
import { useDotView } from './dot/view';
import { DotComposer } from './dot/composer';
import { MemoryChoice } from './dot/memory';
import { Personalize } from './dot/personalize';
import { upload } from './dot/uploads';
import { useWorkspaceDraft } from './workspace-session';

export type AgentOption = {
  id: string;
  name: string | null;
  knowledgeAccess?: boolean;
  maxChildren?: number;
  appearance?: AgentAppearance | null;
} & AgentModel;

export function NewConversation({
  agents,
  models,
  projectId,
  initialAgentId,
  allowSearch = false,
  documents = false,
  files = [],
  dictation = false,
  zone,
  setup,
}: {
  agents: AgentOption[];
  models: readonly OpenAIModel[];
  projectId?: string;
  initialAgentId?: string;
  allowSearch?: boolean;
  documents?: boolean;
  files?: ArtifactMetadata[];
  dictation?: boolean;
  zone?: string;
  setup?: React.ReactNode;
}) {
  const {simple}=useDotView();
  const t = useTranslations();
  const router = useRouter();
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const draftKey = initialAgentId ? `new:agent:${initialAgentId}` : `new:${projectId ?? 'home'}`;
  const [draft, updateDraft] = useWorkspaceDraft(draftKey, {
    prompt: '',
    withoutMemory:false,
    explicit:false,
    local: undefined as File|undefined,
    attempt: undefined as {key:string;file?:File;id:string}|undefined,
    agentId: initialAgentId ?? (simple&&!projectId ? agents.find(a=>a.provider!=='deterministic'&&permitsModel(a,models))?.id:undefined) ?? agents.find((agent) => permitsModel(agent, models))?.id ?? '',
  });
  const [options, showOptions] = useState(false);
  const { prompt } = draft;
  const agentId=simple&&!projectId&&!initialAgentId&&!draft.explicit&&!draft.prompt&&!draft.local&&agents.find(a=>a.id===draft.agentId)?.provider==='deterministic'
    ?agents.find(a=>a.provider!=='deterministic'&&permitsModel(a,models))?.id??draft.agentId:draft.agentId;
  const [error, setError] = useState<ApiError>();
  const [pending, setPending] = useState(false);
  const sending=useRef(false);
  const [searchWeb, setSearchWeb] = useState(false);
  const [attachmentIds, setAttachments] = useState<string[]>([]);
  const [documentFormat, chooseFormat]=useWorkspaceDraft<DocumentFormat|undefined>('new-format:'+draftKey,undefined);
  const setDocumentFormat=(format?:DocumentFormat)=>chooseFormat(()=>format);
  const selected = agents.find((agent) => agent.id === agentId);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending||sending.current) return;
    const text = promptSchema.safeParse(prompt);
    if (!text.success || !selected || !permitsModel(selected, models)) {
      setError('invalid');
      return;
    }
    const project = projectId
      ? {
          projectId,
          includeKnowledge:
            !searchWeb &&
            selected.provider !== 'deterministic' &&
            selected.knowledgeAccess !== false &&
            new FormData(event.currentTarget).has('includeKnowledge'),
        }
      : undefined;
    sending.current=true;
    setPending(true);
    setError(undefined);
    const payload={agentId,prompt:text.data,project,searchWeb,attachmentIds,documentFormat,withoutMemory:draft.withoutMemory};
    const key=JSON.stringify(payload);
    const attempt=draft.attempt?.key===key&&draft.attempt.file===draft.local?draft.attempt:{key,file:draft.local,id:crypto.randomUUID()};
    updateDraft(current=>({...current,attempt}));
    const body={...payload,requestId:attempt.id};
    const result=draft.local?await upload(draft.local,{first:body}):await post('/api/conversations',body,resourceIdSchema);
    if ('error' in result) {
      sending.current=false;
      setPending(false);
      setError(result.error);
      return;
    }
    updateDraft((current) => (current.attempt===attempt && current.prompt === prompt ? { ...current, prompt: '',local:undefined,attempt:undefined,withoutMemory:false } : current));
    setDocumentFormat(undefined);
    router.push(`/workspace/conversations/${result.data.id}`);
    router.refresh();
  }

  const welcome=setup&&<PrepareMessage.Provider value={value=>{
    if(pending||sending.current)return false;
    if(prompt&&prompt!==value&&!confirm(t('Factory.replaceDraft')))return false;
    updateDraft(current=>({...current,agentId,prompt:value}));
    requestAnimationFrame(()=>promptRef.current?.focus());
    return true;
  }}>{setup}</PrepareMessage.Provider>;
  const recovery=<LocalDraft slot={draftKey} value={prompt} disabled={pending} restore={value=>{
    if(value.length>limits.prompt)return false;
    updateDraft(current=>({...current,prompt:value}));return true;
  }}/>;
  if(simple&&!projectId&&selected){
    return <div className="dot-start">
      <Personalize agent={selected}/>
      <h1 className="mt-4 mb-8 text-center text-3xl font-semibold tracking-[-.045em] text-balance sm:text-4xl">{t('Dot.hello')}</h1>
      <DotComposer withoutMemory={draft.withoutMemory} changeMemory={withoutMemory=>updateDraft(d=>({...d,withoutMemory}))} models={models} format={documentFormat} changeFormat={setDocumentFormat} agent={selected} scopeKey={draftKey} zone={zone} input={promptRef} text={prompt} write={value=>updateDraft(d=>({...d,agentId,prompt:value}))}
        disabled={!permitsModel(selected,models)} locked={pending} pending={pending} error={error} send={submit}
        files={files} attachments={attachmentIds} attach={setAttachments}
        documents={documents&&!searchWeb} dictation={dictation} file={draft.local} choose={attachmentIds.length?undefined:local=>{setError(undefined);updateDraft(d=>({...d,agentId,local,attempt:undefined}));}}/>
      {recovery}
      {selected.provider==='deterministic'&&<div className="mt-4 max-w-md text-center text-sm text-muted-foreground"><p>{t('Workspace.demoHint')}</p>{welcome}</div>}
      {searchWeb&&<ResearchConsent checked onChange={setSearchWeb} disabled={pending}/>}
      {documentFormat&&<Button variant="ghost" type="button" onClick={()=>setDocumentFormat(undefined)}>{documentFormat.toUpperCase()} ×</Button>}
    </div>;
  }
  return (
    <>
      {welcome}
      <form noValidate onSubmit={submit} className="composer p-2.5 sm:p-3">
        {draft.local&&<div className="flex items-center justify-between gap-2 p-2 text-sm"><span className="break-all">{draft.local.name}{selected&&selected.provider!=='deterministic'&&' · '+t('Dot.share',{provider:t(`Agents.${selected.provider}`)})}</span>
          <Button type="button" variant="ghost" disabled={pending} onClick={()=>{setError(undefined);updateDraft(d=>({...d,local:undefined,attempt:undefined}));}} aria-label={t('Files.detach',{file:draft.local.name})}>×</Button></div>}
        <Label className="sr-only" htmlFor="new-prompt">
          {t('Chat.prompt')}
        </Label>
        <Textarea
          id="new-prompt"
          ref={promptRef}
          value={prompt}
          onChange={(event) => updateDraft((current) => ({ ...current, prompt: event.target.value }))}
          readOnly={pending}
          required
          onKeyDown={submitWithShortcut}
          aria-keyshortcuts="Control+Enter Meta+Enter"
          maxLength={limits.prompt}
          placeholder={t('Chat.placeholder')}
          className="max-h-52 min-h-20 resize-y border-transparent bg-transparent shadow-none"
        />
        <MemoryChoice withoutMemory={draft.withoutMemory} disabled={pending} changeMemory={withoutMemory=>updateDraft(d=>({...d,withoutMemory}))}/>
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 pt-2">
          <div className={initialAgentId ? 'min-w-0 flex-1' : 'grid min-w-0 gap-1 max-sm:w-full'}>
            {!initialAgentId && (
              <>
                <Label htmlFor="selected-agent" className="sr-only">
                  {t('Workspace.agent')}
                </Label>
                <div className="flex min-w-0 items-center gap-2">
                  {selected && <AgentAvatar agentId={selected.id} appearance={selected.appearance} className="size-8" />}
                  <SearchChoice
                    id="selected-agent"
                    value={agentId}
                    onChange={(id) => {
                      updateDraft((current) => ({ ...current, explicit:true,agentId: id }));
                      setAttachments([]);
                    }}
                    disabled={pending}
                    className="max-w-60 rounded-full"
                    items={agents.map((agent) => ({
                      value: agent.id,
                      label: agent.name ?? t('Agents.defaultName'),
                      disabled: !permitsModel(agent, models),
                    }))}
                  />
                </div>
              </>
            )}
            {selected?.model && (
              <p className="truncate px-1 text-xs text-muted-foreground" dir="ltr">
                {selected.model}
                {selected.reasoningEffort && selected.reasoningEffort !== 'none'
                  ? ` · ${t('Focus.reasoning')} · ${t(`Models.effort.${selected.reasoningEffort}`)}`
                  : ''}
              </p>
            )}
          </div>
          {documents && (
            <div className="flex min-w-0 items-center">
              <ActionDialog
                compact={!projectId && !documentFormat && !attachmentIds.length}
                label={t('Files.options')}
                open={options}
                onOpenChange={showOptions}
                trigger={
                  <>
                    <Paperclip aria-hidden="true" />
                    <span className={!projectId ? 'sr-only' : ''}>{t('Files.options')}</span>
                    {attachmentIds.length > 0 && ' · ' + attachmentIds.length}
                    {documentFormat && ' · ' + documentFormat.toUpperCase()}
                  </>
                }
              >
                <div className="mt-2 grid gap-2">
                  <DocumentChoice
                    value={documentFormat}
                    change={setDocumentFormat}
                    disabled={pending}
                    demo={selected?.provider === 'deterministic'}
                  />
                  {!searchWeb && !!files.length && (
                    <AttachmentPicker
                      files={files}
                      images={!!selected && acceptsImages(selected)}
                      selected={attachmentIds}
                      change={setAttachments}
                      disabled={pending}
                    />
                  )}
                </div>
                <Button type="button" className="mt-4" onClick={() => showOptions(false)}>
                  {t('Focus.apply')}
                </Button>
              </ActionDialog>
            </div>
          )}
          <Button
            type="submit"
            disabled={pending || !prompt.trim() || !selected || !permitsModel(selected, models)}
            size={projectId ? 'default' : 'icon'}
            className="ml-auto shrink-0 rounded-full"
            title={t('Chat.shortcut')}
          >
            <span className={projectId ? '' : 'sr-only'}>{pending ? t('Workspace.starting') : t('Workspace.start')}</span>
            <ArrowUp aria-hidden="true" />
          </Button>
        </div>
        {allowSearch && !draft.local && (
          <div className="px-1 pt-3">
            <ResearchConsent
              checked={searchWeb}
              onChange={(value) => {
                setSearchWeb(value);
                setAttachments([]);
              }}
              disabled={pending}
            />
          </div>
        )}
        {!searchWeb &&
          projectId &&
          selected &&
          selected.provider !== 'deterministic' &&
          selected.knowledgeAccess !== false &&
          permitsModel(selected, models) && (
            <div className="mt-3">
              <KnowledgeConsent lifetime="conversation" />
            </div>
          )}
        {error && (
          <p role="alert" className="px-2 pt-2 text-sm text-danger">
            {t(`Errors.${error}`)}
          </p>
        )}
      </form>
      {recovery}
      <p className="mx-auto mt-3 max-w-prose text-center text-xs leading-5 text-muted-foreground">
        {t(
          selected?.provider === 'openai'
            ? 'Workspace.openAIHint'
            : selected && selected.provider !== 'deterministic'
              ? 'Workspace.providerHint'
              : 'Workspace.demoHint',
        )}
      </p>
      {!prompt && selected?.provider === 'deterministic' && (
        <div className="mt-1 flex flex-wrap items-center justify-center gap-1">
          <span className="hidden px-1 text-xs font-medium text-muted-foreground sm:inline">
            {t('Workspace.suggestions')}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-auto min-h-9 rounded-full py-1 text-xs whitespace-normal"
            disabled={pending}
            onClick={() => {
              updateDraft((current) => ({ ...current, prompt: t('Workspace.example') }));
              promptRef.current?.focus();
            }}
          >
            <CornerDownRight aria-hidden="true" />
            {t('Workspace.example')}
          </Button>
        </div>
      )}
    </>
  );
}
