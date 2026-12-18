'use client';

import { PanelRightClose, X } from 'lucide-react';
import type { ArtifactMetadata, TaskSummary, TurnSnapshot } from '@overdot/core';
import { isActive } from '@overdot/core';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { type ReactNode, useRef } from 'react';
import { Button } from './ui/button';
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from './ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';
import { LocalTimestamp } from './local-timestamp';
import { TurnDeliverables } from './files/turn-deliverables';
import { LinkedTaskActivity } from './tasks/linked-task-activity';
import { Recall } from './tasks/lessons';
import { ResearchResults } from './tasks/research-results';

export const inspectorTabs = ['files', 'sources', 'activity', 'context'] as const;
export type InspectorTab = (typeof inspectorTabs)[number];
export type Inspection = { tab: InspectorTab; turnId?: string };

export function InspectorSurface({ id, desktop, open, onClose, onClosed, children }: {
  id: string; desktop: boolean; open: boolean; onClose: () => void; onClosed: () => void; children: ReactNode;
}) {
  const t = useTranslations();
  const closeButton = useRef<HTMLButtonElement>(null);
  if (desktop) return open ? <aside id={id} aria-labelledby={`${id}-title`} className="relative flex min-h-0 min-w-0 flex-col overflow-hidden border-l bg-inspector"
    onKeyDown={(event) => { if (!event.defaultPrevented && event.key === 'Escape') { event.preventDefault(); onClose(); } }}>
    <header className="flex shrink-0 items-center justify-between gap-2 border-b px-4 py-2">
      <h2 id={`${id}-title`} tabIndex={-1} className="font-semibold">{t('StudioChat.inspector')}</h2>
      <Button type="button" size="icon" variant="ghost" onClick={onClose} aria-label={t('Common.close')}><PanelRightClose aria-hidden="true" /></Button>
    </header>
    {children}
  </aside> : null;
  return <Sheet open={open} onOpenChange={(value) => { if (!value) onClose(); }}>
    <SheetContent id={id} side="right" closeLabel={t('Common.close')} showCloseButton={false}
      onOpenAutoFocus={(event) => { event.preventDefault(); closeButton.current?.focus(); }}
      onCloseAutoFocus={(event) => { event.preventDefault(); onClosed(); }}
      className="h-dvh w-full max-w-none gap-0 border-0 bg-inspector sm:max-w-none">
      <SheetHeader className="relative border-b pr-16">
        <SheetTitle>{t('StudioChat.inspector')}</SheetTitle><SheetDescription className="sr-only">{t('StudioChat.inspectorHint')}</SheetDescription>
        <SheetClose asChild><Button ref={closeButton} type="button" size="icon" variant="ghost" className="absolute top-2 right-2 size-11" aria-label={t('Common.close')}><X aria-hidden="true" /></Button></SheetClose>
      </SheetHeader>
      {children}
    </SheetContent>
  </Sheet>;
}

const panel = 'min-h-0 min-w-0 space-y-3 overflow-y-auto overscroll-contain px-3 pt-1 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-4';

type ProjectContext = { id: string; name: string; includeKnowledge: boolean };

export function ConversationInspection({ selection, select, jump, turns, files, manage, documents, project, timeZone, shelf, linked, taskForm }: {
  selection: Inspection;
  select: (next: Inspection) => void;
  jump: (turn: TurnSnapshot) => void;
  turns: TurnSnapshot[];
  files: ArtifactMetadata[];
  manage: boolean;
  documents: boolean;
  project?: ProjectContext;
  timeZone?: string;
  shelf: ReactNode;
  linked: TaskSummary[];
  taskForm: ReactNode;
}) {
  const t = useTranslations();
  const chosen = turns.find(({ id }) => id === selection.turnId);
  const reportTurns = turns.filter((turn) => !isActive(turn.state)).toReversed();
  const sources = turns.filter((turn) => turn.search).toReversed();
  const attachments = turns.filter((turn) => turn.attachmentIds?.length);
  const fileNames = new Map(files.map(({ id, filename }) => [id, filename]));
  const timestamp = (turn: TurnSnapshot) => <LocalTimestamp value={turn.createdAt} configuredTimeZone={timeZone} />;
  const turnLink = (turn: TurnSnapshot) => <Button type="button" size="sm" variant="outline" className="h-auto min-h-9 flex-wrap whitespace-normal" onClick={() => jump(turn)}>{t('StudioChat.goToTurn')} · {timestamp(turn)}</Button>;

  function turnOptions(items: TurnSnapshot[], tab: InspectorTab) {
    return <ul className="grid divide-y">{items.map((turn) => <li key={turn.id} className="min-w-0">
      <Button type="button" variant="ghost" className="h-auto min-h-11 w-full justify-start py-2 text-left whitespace-normal" onClick={() => select({ tab, turnId: turn.id })}>
        <span className="min-w-0"><span dir="auto" className="line-clamp-1 [overflow-wrap:anywhere]">{turn.prompt}</span><span className="block text-xs font-normal text-muted-foreground">{timestamp(turn)}</span></span>
      </Button>
    </li>)}</ul>;
  }

  return <Tabs className="min-h-0 min-w-0 flex-1" value={selection.tab} onValueChange={(tab) => {
    const next = inspectorTabs.find((item) => item === tab);
    if (next) select({ tab: next });
  }}>
    <TabsList aria-label={t('StudioChat.inspector')} className="mx-3 mt-3 grid w-auto shrink-0 grid-cols-2 group-data-[orientation=horizontal]/tabs:h-auto sm:mx-4 min-[480px]:grid-cols-4">
      {inspectorTabs.map((tab) => <TabsTrigger key={tab} value={tab} className="h-full min-h-11 px-1 text-[.8125rem] leading-tight whitespace-normal">{t(`StudioChat.tabs.${tab}`)}</TabsTrigger>)}
    </TabsList>
    <TabsContent value="files" className={panel}>
      {chosen && documents && !isActive(chosen.state) ? <section className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="ghost" onClick={() => select({ tab: 'files' })}>{t('StudioChat.allFiles')}</Button>
          {turnLink(chosen)}
        </div>
        <h3 className="font-semibold">{t('Files.deliverables')}</h3>
        <TurnDeliverables key={chosen.id} turnId={chosen.id} completed={chosen.state === 'completed'} manage={manage} />
      </section> : documents ? <>
        <h3 className="font-semibold">{t('StudioChat.conversationFiles')}</h3>
        {shelf}
        {!!reportTurns.length && <section className="space-y-1 border-t pt-3"><h3 className="font-semibold">{t('Files.deliverables')}</h3>{turnOptions(reportTurns, 'files')}</section>}
      </> : <p className="text-sm text-muted-foreground">{t('StudioChat.noFiles')}</p>}
    </TabsContent>
    <TabsContent value="sources" className={panel}>
      <p className="text-sm text-muted-foreground">{t('StudioChat.sourcesHint')}</p>
      {chosen?.search ? <>
        <div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="ghost" onClick={() => select({ tab: 'sources' })}>{t('StudioChat.allSources')}</Button>{turnLink(chosen)}</div>
        <ResearchResults key={chosen.id} compact sources={chosen.search.sources} search={chosen.search} configuredTimeZone={timeZone}
          save={manage && project && chosen.state === 'completed' ? { lane: 'turn', id: chosen.id } : undefined} />
      </> : sources.length ? turnOptions(sources, 'sources') : <p className="text-sm text-muted-foreground">{t('StudioChat.noSources')}</p>}
    </TabsContent>
    <TabsContent value="activity" className={panel}>
      <h3 className="font-semibold">{t('Collaboration.conversationTasks')}</h3>
      <p className="text-sm text-muted-foreground">{t('Collaboration.conversationHint')}</p>
      {linked.length ? <ul className="grid gap-2">{linked.map((run) => <li key={run.id}><LinkedTaskActivity task={run} timeZone={timeZone} /></li>)}</ul> : <p className="text-sm text-muted-foreground">{t('StudioChat.noRuns')}</p>}
      {taskForm}
      <Link href="/workspace/activity" className="inline-block text-sm font-medium underline underline-offset-4">{t('Activity.heading')}</Link>
    </TabsContent>
    <TabsContent value="context" className={panel}>
      <section className="space-y-2">
        <h3 className="font-semibold">{t('StudioChat.availableContext')}</h3>
        {project ? <><Link dir="auto" href={`/workspace/projects/${project.id}#project-knowledge`} className="text-sm underline underline-offset-4 [overflow-wrap:anywhere]">{project.name}</Link>
          <p className="text-sm text-muted-foreground">{t(project.includeKnowledge ? 'StudioChat.knowledgeOptedIn' : 'StudioChat.knowledgeOff')}</p></> : <p className="text-sm text-muted-foreground">{t('StudioChat.noProject')}</p>}
        <Recall items={(chosen??turns.at(-1))?.recall}/>
        <Link href="/docs/agents#guide-steps" target="_blank" rel="noopener" className="text-sm text-brand-accent underline underline-offset-4">{t('StudioChat.guide')}</Link>
      </section>
      <section className="space-y-2 border-t pt-3">
        <h3 className="font-semibold">{t('StudioChat.recordedInputs')}</h3>
        <p className="text-sm text-muted-foreground">{t('StudioChat.inputHint')}</p>
        {attachments.length ? <ul className="grid gap-2">{attachments.toReversed().map((turn) => <li key={turn.id} className="space-y-2 rounded-lg border bg-card p-3">
          <ul className="space-y-1 text-sm">{turn.attachmentIds?.map((id) => <li key={id} dir="auto" className="[overflow-wrap:anywhere]">{fileNames.get(id) ?? t('StudioChat.unknownInput')}</li>)}</ul>
          {turnLink(turn)}
        </li>)}</ul> : <p className="text-sm text-muted-foreground">{t('StudioChat.noInputs')}</p>}
      </section>
    </TabsContent>
  </Tabs>;
}
