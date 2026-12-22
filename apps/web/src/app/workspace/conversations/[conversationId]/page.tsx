import { idSchema, mayManage, permitsModel } from '@overdot/core';
import { artifactStorageEnabled, realtimeConfig, transcriptionEnabled, webSearchEnabled } from '@overdot/core/config';
import { dictationAvailable, projectRepository, taskRepository } from '@overdot/db/workspace';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { Conversation } from '@/components/conversation';
import { getPreferences } from '@/i18n/request';
import { filesFor } from '@/server/files';
import { getDatabase, requireWorkspace } from '@/server/context';

export default async function ConversationPage({ params, searchParams }: {
  params: Promise<{ conversationId: string }>;
  searchParams: Promise<{ before?: string | string[] }>;
}) {
  const { ownerId, repository, models, scope } = await requireWorkspace();
  const [{ conversationId }, query, preferences, t] = await Promise.all([params, searchParams, getPreferences(), getTranslations('Agents')]);
  const cursor = idSchema.optional().safeParse(query.before);
  if (!idSchema.safeParse(conversationId).success || !cursor.success) notFound();
  const before = cursor.data;
  const thread = await repository.findConversation(conversationId);
  if (!thread) notFound();
  const documents = !!artifactStorageEnabled();
  const store = filesFor(ownerId);
  const projectId = thread.project?.projectId;
  const [{ turns, olderThan }, linked,project,memberships, files, projectFiles] = await Promise.all([
    repository.history(conversationId, before),
    taskRepository(getDatabase(), ownerId).fromConversation(conversationId),
    projectId ? projectRepository(getDatabase(), ownerId).find(projectId) : undefined,
    projectRepository(getDatabase(),ownerId).memberships(),
    documents ? store.list({ conversationId }) : [],
    documents && projectId ? store.list({ projectId }) : [],
  ]);
  if (!turns.length) notFound();
  const voice = realtimeConfig();
  const realtime = thread.agent.provider === 'openai' && voice?.workspaces.includes(ownerId) ? voice.models : [];
  const { id, name, model, provider, reasoningEffort, maxChildren, knowledgeAccess, appearance } = thread.agent;
  return <Conversation personal={scope.role==='personal'&&scope.actorId===ownerId} memberships={memberships.filter(p=>p.agent===id)} key={`${conversationId}:${before ?? 'latest'}`} id={conversationId} title={thread.title} initial={turns}
    agent={name ?? t('defaultName')} before={before} olderThan={olderThan} composerDisabled={!permitsModel(thread.agent, models)} manage={mayManage(scope)}
    configuredTimeZone={preferences.timeZone} allowSearch={webSearchEnabled()} project={project && thread.project ? { id: project.id, name: project.name, includeKnowledge: thread.project.includeKnowledge } : undefined}
    documents={documents} initialFiles={files} projectFiles={projectFiles} model={{ id, name, model, provider, reasoningEffort, maxChildren, knowledgeAccess, appearance }} models={models}
    dictation={transcriptionEnabled()&&await dictationAvailable(getDatabase(),ownerId)} transcription={transcriptionEnabled()} realtime={realtime} linked={linked} />;
}
