import { getTranslations } from 'next-intl/server';
import { DEFAULT_AVATAR_SETTINGS } from '@overdot/core/appearance';
import type { ContextGraph } from '@overdot/core';
import { ContextExplorer } from './explorer';

export async function ExampleMap() {
  const t = await getTranslations('ContextMap.demo');
  const data: ContextGraph = {
    initial: 'brief',
    nodes: [
      { key: 'atlas', kind: 'project', title: 'Atlas' },
      { key: 'vega', kind: 'agent', title: 'Vega', appearance: {
        shape: 'sphere', color: '#202337', settings: { ...DEFAULT_AVATAR_SETTINGS, expression: 'curious' },
      } },
      { key: 'nova', kind: 'agent', title: 'Nova', appearance: {
        shape: 'cloud', color: '#6352bb', settings: { ...DEFAULT_AVATAR_SETTINGS, expression: 'happy' },
      } },
      { key: 'chat', kind: 'chat', title: t('chat') },
      { key: 'brief', kind: 'task', title: t('task') },
      { key: 'criteria', kind: 'memory', title: t('memory'), version: 2 },
      { key: 'review', kind: 'skill', title: t('skill'), version: 3 },
      { key: 'pdf', kind: 'file', title: 'Atlas.pdf' },
      { key: 'web', kind: 'source', title: 'data.europa.eu' },
    ],
    links: [
      { from: 'brief', to: 'pdf', relation: 'output' },
      { from: 'chat', to: 'brief', relation: 'handoff' },
      { from: 'vega', to: 'brief', relation: 'agent' },
      { from: 'brief', to: 'criteria', relation: 'recall' },
      { from: 'brief', to: 'review', relation: 'snapshot' },
      { from: 'atlas', to: 'brief', relation: 'project' },
      { from: 'atlas', to: 'nova', relation: 'lead' },
      { from: 'atlas', to: 'vega', relation: 'member' },
      { from: 'vega', to: 'chat', relation: 'agent' },
      { from: 'criteria', to: 'web', relation: 'reference' },
      { from: 'vega', to: 'review', relation: 'active' },
      { from: 'atlas', to: 'criteria', relation: 'project' },
      { from: 'atlas', to: 'chat', relation: 'project' },
      { from: 'atlas', to: 'pdf', relation: 'project' },
    ],
  };
  return <ContextExplorer data={data} demo={{
    atlas: t('atlasBody'), vega: t('vegaBody'), nova: t('novaBody'), chat: t('chatBody'),
    brief: t('briefBody'), criteria: t('criteriaBody'), review: t('reviewBody'), pdf: t('pdfBody'), web: t('webBody'),
  }} />;
}
