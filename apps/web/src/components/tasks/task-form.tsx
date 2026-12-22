'use client';

import { ArrowUpRight } from 'lucide-react';
import { codingProvider, type ApiError, type ArtifactMetadata, type DocumentFormat, type OpenAIModel, limits, permitsModel, createTaskSchema, researchLimits, researchUrlsSchema, scheduleDays, taskConfirmationSchema } from '@overdot/core';
import { z } from 'zod';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type FormEvent, useRef, useState } from 'react';
import type { AgentOption } from '@/components/new-conversation';
import { acceptsImages } from '@overdot/core';
import { TranscriptPicker } from '@/components/files/media-controls';
import { AttachmentPicker, DocumentChoice } from '@/components/files/file-controls';
import { ResearchConsent } from '@/components/research-consent';
import { KnowledgeConsent } from '@/components/projects/knowledge-consent';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input, Label, Textarea } from '@/components/ui/fields';
import { post } from '@/lib/http-client';
import { SearchChoice } from '@/components/ui/choice';
import { useWorkspaceDraft } from '@/components/workspace-session';

type Draft = z.infer<typeof createTaskSchema>;

function localInstant(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/u.test(value)) return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16) === value ? date.toISOString() : undefined;
}

type CodingOption = { id: string; name: string; revision: string; agentId: string; parentAgentId: string };

export function TaskForm({ seed,connections=[],agents, models, projectId, conversationId, codingOptions = [], allowNavigation=false,allowResearch = false, allowSearch = false, documents = false, files = [], voiceDrafts=[] }:  { seed?:string;connections?:{agentId:string|null;revision:number;id:string;name:string}[];agents: AgentOption[]; models: readonly OpenAIModel[]; projectId?: string; conversationId?: string; codingOptions?: CodingOption[]; allowNavigation?:boolean;allowResearch?: boolean; allowSearch?: boolean; documents?: boolean; files?: ArtifactMetadata[];voiceDrafts?:{id:string;text:string}[] }) {
  const t = useTranslations();
  const router = useRouter();
  const [objectiveText, setObjectiveText] = useWorkspaceDraft(`objective:${conversationId ?? projectId ?? 'workspace'}`, seed??'');
  const [voiceDraft,setVoiceDraft]=useState('');
  const [agentId, setAgentId] = useState(agents.find((option) => permitsModel(option, models))?.id ?? '');
  const [error, setError] = useState<ApiError>();
  const [pending, setPending] = useState(false);
  const [scheduleZone, setScheduleZone] = useState<string>();
  const [documentFormat, setDocumentFormat] = useState<DocumentFormat>();
  const [attachments, setAttachments] = useState<string[]>([]);
  const [mix,setMix]=useState(false);
  const [research, setResearch] = useState(false);
  const [searchWeb, setSearchWeb] = useState(false);
  const [localTime, setLocalTime] = useState('');
  const [codingAgent, setCodingAgent] = useState('none');
  const [shareRepositoryKnowledge, setShareRepositoryKnowledge] = useState(false);
  const draft = useRef<Draft>(null);
  const agent = agents.find((option) => option.id === agentId);
  const knowledge = agent?.knowledgeAccess !== false && ((agent && agent.provider !== 'deterministic') || ((agent?.maxChildren ?? 0) > 0 && !documentFormat && !attachments.length));
  const prefix = conversationId ? 'linked-task' : 'task';
  const start = localInstant(localTime);
  const when = scheduleZone && start ? { runAt: start, timeZone: scheduleZone } : undefined;
  const availableCoding = !documentFormat && !attachments.length && !research && !searchWeb && !scheduleZone && (agent?.maxChildren ?? 0) > 0 ? codingOptions.filter((option) => option.parentAgentId === agentId).filter((option) => {
    const worker = agents.find(({ id }) => id === option.agentId);
    return worker && codingProvider(worker.provider) && permitsModel(worker, models) && (agent?.provider !== 'deterministic' || worker.provider === 'deterministic');
  }) : [];
  const selectedCoding = availableCoding.find((option) => option.agentId === codingAgent);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (scheduleZone && !when) {
      setError('invalid');
      return;
    }
    const data = new FormData(event.currentTarget);
    const objective = String(data.get('objective') ?? '').trim();
    const project = projectId ? { projectId, includeKnowledge: !research && !searchWeb && knowledge && data.has('includeKnowledge') } : undefined;
    const sources = research ? researchUrlsSchema.safeParse(String(data.get('researchUrls') ?? '').split(/\r?\n/u).map((value) => value.trim()).filter(Boolean)) : undefined;
    if (sources && !sources.success) { setError('invalid'); return; }
    const researchUrls = sources?.data;
    const prior = draft.current;
    const sameScope = prior?.project?.projectId === project?.projectId && prior?.project?.includeKnowledge === project?.includeKnowledge;
    const sameSchedule = prior?.schedule?.runAt === when?.runAt && prior?.schedule?.timeZone === when?.timeZone;
    const coding = selectedCoding && { agentId: selectedCoding.agentId, repositoryId: selectedCoding.id, revision: selectedCoding.revision, includeRepositoryKnowledge: shareRepositoryKnowledge };
    const learn=data.has('learn');
    const navigation=research&&data.has('navigate')?(data.has('remember')?'remember':'temporary'):undefined;
    const [pin,...extras]=connections.filter(c=>data.getAll('pin').includes(c.id)&&c.agentId===agentId).map(({id,revision})=>({id,revision}));
    const connectorPin=pin?{...pin,extras:extras.length?extras:undefined}:undefined;
    const combine=research&&mix&&(attachments.length||connectorPin)?true:undefined;
    const requestId = JSON.stringify(prior?.connectorPin?.extras)===JSON.stringify(connectorPin?.extras)&&prior?.connectorPin?.id===connectorPin?.id && prior?.connectorPin?.revision===connectorPin?.revision && !!prior?.learn===learn && prior?.navigation===navigation && sameScope && sameSchedule && prior?.documentFormat === documentFormat && JSON.stringify(prior?.attachmentIds ?? []) === JSON.stringify(attachments) && !!prior?.searchWeb === searchWeb && JSON.stringify(prior?.researchUrls) === JSON.stringify(researchUrls) && JSON.stringify(prior?.coding) === JSON.stringify(coding) && prior?.agentId === agentId && prior.objective === objective ? prior.requestId : crypto.randomUUID();
    const parsed = createTaskSchema.safeParse({ combine,connectorPin,learn,navigation,requestId, agentId, objective, project, conversationId, schedule: when, coding, researchUrls, searchWeb, documentFormat, attachmentIds: attachments });
    if (!parsed.success) { setError('invalid'); return; }
    draft.current = parsed.data;
    setError(undefined);
    setPending(true);
    const result = await post('/api/tasks', parsed.data, taskConfirmationSchema);
    if ('error' in result) {
      if (result.error === 'idempotencyConflict') draft.current = null;
      setError(result.error);
      setPending(false);
      return;
    }
    setObjectiveText((current) => current.trim() === objective ? '' : current);
    router.push(`/workspace/tasks/${result.data.id}`);
  }

  return (
    <form noValidate onSubmit={submit} className="grid min-w-0 content-start gap-4 rounded-2xl border border-border bg-card p-5 sm:p-6">
      <h2 className="text-xl font-semibold tracking-tight">{t('Tasks.create')}</h2>
      <div className="grid gap-2">
        {!conversationId && <>
          <Label htmlFor={`${prefix}-agent`}>{t('Workspace.agent')}</Label>
          <SearchChoice id={`${prefix}-agent`} value={agentId} onChange={(id) => { setAgentId(id); setAttachments([]); setCodingAgent('none'); setShareRepositoryKnowledge(false); }} describedBy={`${prefix}-model-note`} items={agents.map((option) => ({
            value: option.id, label: option.name ?? t('Agents.defaultName'), disabled: !permitsModel(option, models),
          }))} />
        </>}
        <p id={`${prefix}-model-note`} className="text-xs leading-5 text-muted-foreground">{t(agent?.provider === 'openai' ? 'Tasks.liveHint' : agent && agent.provider !== 'deterministic' ? 'Tasks.providerHint' : (agent?.maxChildren ?? 0) > 0 ? 'Collaboration.demoHint' : 'Workspace.demoHint')}</p>
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${prefix}-objective`}>{t('Tasks.objective')}</Label>
        {voiceDrafts.length>0&&<div className="space-y-2"><Label htmlFor={`${prefix}-voice`}>{t('Realtime.pickTranscript')}</Label>
          <SearchChoice id={`${prefix}-voice`} disabled={pending} value={voiceDraft} onChange={setVoiceDraft} items={voiceDrafts.map(({id,text})=>({value:id,label:text.slice(0,96)}))}/>
          <Button type="button" size="sm" variant="outline" disabled={!voiceDraft||pending} onClick={()=>{
            const transcript=voiceDrafts.find(({id})=>id===voiceDraft)?.text;
            if(transcript)setObjectiveText((current)=>[current.trim(),transcript].filter(Boolean).join('\n\n').slice(0,limits.prompt));
          }}>{t('Realtime.useTaskDraft')}</Button></div>}
        <Textarea id={`${prefix}-objective`} name="objective" value={objectiveText} onChange={(event)=>setObjectiveText(()=>event.currentTarget.value)} maxLength={limits.prompt} required placeholder={t('Tasks.placeholder')} />
        {!research&&!searchWeb&&!scheduleZone&&!selectedCoding&&<TranscriptPicker files={files} disabled={pending} accept={(text)=>{setObjectiveText((current)=>[current.trim(),text].filter(Boolean).join('\n\n').slice(0,limits.prompt));document.getElementById(`${prefix}-objective`)?.focus();}}/>}
      </div>
      {allowSearch && !conversationId && !scheduleZone && <ResearchConsent checked={searchWeb} onChange={(checked) => { setSearchWeb(checked); setResearch(false); setAttachments([]); setCodingAgent('none'); setShareRepositoryKnowledge(false); }} />}
      {allowResearch && !conversationId && !scheduleZone && <div className="grid gap-2">
        <Label className="flex items-center gap-2" htmlFor={`${prefix}-research`}>
          <Checkbox id={`${prefix}-research`} checked={research} onCheckedChange={(checked) => { setResearch(checked === true); setMix(false); setSearchWeb(false); setAttachments([]); setCodingAgent('none'); setShareRepositoryKnowledge(false); }} />
          {t('Research.enable')}
        </Label>
        {research && <>
          <Label htmlFor={`${prefix}-sources`}>{t('Research.urls')}</Label>
          <Textarea id={`${prefix}-sources`} name="researchUrls" required maxLength={researchLimits.urls * (researchLimits.url + 1)} aria-describedby={`${prefix}-research-hint`} />
          {allowNavigation&&!documentFormat&&!mix&&<NavigationChoice/>}
          {projectId&&<Label className="flex items-center gap-2"><Checkbox checked={mix} onCheckedChange={v=>{setMix(v===true); setAttachments([])}}/>{t('Workflows.combine')}</Label>}
          {mix&&connections.some(c=>c.agentId===agentId)&&<fieldset key={agentId} className="grid gap-2"><legend>{t('Flow.sources')}</legend>{connections.filter(c=>c.agentId===agentId).map(c=><Label key={c.id} className="flex items-center gap-2"><input type="checkbox" name="pin" value={c.id}/>{c.name} · v{c.revision}</Label>)}</fieldset>}
          <p id={`${prefix}-research-hint`} className="text-xs leading-5 text-muted-foreground">{t('Research.hint')}</p>
        </>}
      </div>}
      {documents && !scheduleZone && !selectedCoding && <DocumentChoice value={documentFormat} change={setDocumentFormat} disabled={pending} demo={agent?.provider === 'deterministic'} />}
      {documents && !!files.length && (!research||mix) && !searchWeb && !scheduleZone && !selectedCoding && <AttachmentPicker task files={files} images={!!agent&&acceptsImages(agent)} selected={attachments} change={setAttachments} disabled={pending} />}
      {projectId&&!conversationId&&!research&&!searchWeb&&!scheduleZone&&!selectedCoding&&<Label className="flex items-center gap-2"><Checkbox name="learn"/><span>{t('Learn.auto')}<small className="mt-1 block font-normal text-muted-foreground">{t('Learn.cost')}</small></span></Label>}
      {!research && !searchWeb && projectId && agent && knowledge && permitsModel(agent, models) && <KnowledgeConsent lifetime="task" />}
      {!!availableCoding.length && <div className="grid gap-2">
        <Label htmlFor={`${prefix}-coding-consent`}>{t('Coding.delegation')}</Label>
        <SearchChoice id={`${prefix}-coding-consent`} describedBy={`${prefix}-coding-hint`} value={codingAgent} onChange={(value) => { setCodingAgent(value); setShareRepositoryKnowledge(false); }} items={[
          { value: 'none', label: t('Coding.noDelegation') }, ...availableCoding.map((option) => ({ value: option.agentId, label: `${agents.find(({ id }) => id === option.agentId)?.name ?? t('Agents.defaultName')} · ${option.name} · ${option.revision.slice(0, 8)}` })),
        ]} />
        <p id={`${prefix}-coding-hint`} className="text-xs text-muted-foreground">{t('Coding.delegationHint')}</p>
        {selectedCoding && <><p className="font-mono text-xs text-muted-foreground [overflow-wrap:anywhere]">{selectedCoding.revision}</p>
          <Label htmlFor={`${prefix}-repository-knowledge`} className="flex items-center gap-2"><Checkbox id={`${prefix}-repository-knowledge`} checked={shareRepositoryKnowledge} onCheckedChange={(checked) => setShareRepositoryKnowledge(checked === true)} />{t('Coding.shareKnowledge')}</Label></>}
      </div>}
      <div className="grid gap-2">
        <Label className="flex items-center gap-2" htmlFor={`${prefix}-schedule`}>
          <Checkbox id={`${prefix}-schedule`} checked={!!scheduleZone} onCheckedChange={(checked) => { setResearch(false); setSearchWeb(false); setAttachments([]); setDocumentFormat(undefined); setScheduleZone(checked === true ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined); setCodingAgent('none'); setShareRepositoryKnowledge(false); }} />
          {t('Schedule.once')}
        </Label>
        {scheduleZone && <div className="grid gap-1.5">
          <Label htmlFor={`${prefix}-run-at`}>{t('Schedule.at', { zone: scheduleZone })}</Label>
          <Input id={`${prefix}-run-at`} type="datetime-local" value={localTime} onChange={(event) => setLocalTime(event.currentTarget.value)} aria-describedby={`${prefix}-schedule-hint`} />
          <p id={`${prefix}-schedule-hint`} className="text-xs text-muted-foreground">{t('Schedule.hint', { days: scheduleDays })}</p>
          {when && <p className="text-xs text-muted-foreground">{t('Schedule.preview', { utc: when.runAt.slice(0, 16).replace('T', ' ') })}</p>}
          {localTime && !when && <p role="status" className="text-xs text-danger">{t('Schedule.invalidLocal')}</p>}
        </div>}
      </div>
      {error && <p role="alert" className="text-sm text-danger">{t(`Errors.${error}`)}</p>}
      {(!agent || !permitsModel(agent, models)) && <p role="status" className="text-sm text-muted-foreground">{t('Workspace.unavailable')}</p>}
      <Button type="submit" disabled={pending || !agent || !permitsModel(agent, models) || (!!scheduleZone && !when)} className="w-fit">{t(pending ? 'Tasks.submitting' : scheduleZone ? 'Schedule.submit' : 'Tasks.submit')} <ArrowUpRight aria-hidden="true" /></Button>
    </form>
  );
}

function NavigationChoice(){
 const t=useTranslations('Learn');
 const [on,change]=useState(false);
 const [message,set]=useState('');
 async function forget(){
  const result=await post('/api/tasks/forget',{},z.object({forgotten:z.literal(true)}));
  set('error' in result?t('effectFail'):t('forgotten'));
 }
 return <div className="grid gap-2 rounded-lg border p-3">
 <Label className="flex gap-2"><Checkbox name="navigate" checked={on} onCheckedChange={v=>change(v===true)}/>{t('browse')}</Label>
 {on&&<><p className="text-xs text-muted-foreground">{t('browseHint')}</p>
 <Label className="flex gap-2"><Checkbox name="remember"/>{t('remember')}</Label></>}
 <Button type="button" className="h-auto whitespace-normal" variant="outline" onClick={()=>void forget()}>{t('forget')}</Button><p role="status" className="text-xs">{message}</p>
 </div>
}
