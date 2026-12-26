import {Inspector} from '@/components/context-map/inspector';
import { TaskTrail } from '@/components/tasks/trail';
import { idSchema, mayManage } from '@overdot/core';
import { artifactStorageEnabled } from '@overdot/core/config';
import { contextMap } from '@overdot/db/workspace';
import { BookOpen, Network } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { ContextExplorer } from '@/components/context-map/explorer';
import { Button } from '@/components/ui/button';
import { getDatabase, requireWorkspace } from '@/server/context';

export default async function MapPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ ownerId, scope }, query, t] = await Promise.all([requireWorkspace(), searchParams, getTranslations()]);
  const keys = (['project', 'agent', 'chat', 'task'] as const).filter((key) => query[key] !== undefined);
  const kind = keys[0];
  const id = kind && idSchema.safeParse(query[kind]).data;
  if (keys.length > 1 || (kind && !id)) notFound();
  const focus = kind && id ? { kind, id } : undefined;
  const data = await contextMap(getDatabase(), ownerId, {
    focus, files: !!artifactStorageEnabled(), manage: mayManage(scope),
  });
  if (!data) notFound();
  const start = data.nodes.find((node) => node.key === data.initial)!;
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-350 gap-5 px-4 py-6 sm:px-7 sm:py-9">
      <TaskTrail scope={scope.actorId + '.' + ownerId} />
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-3xl font-semibold tracking-tight">{t('Workspace.map')}</h1>
          {focus && <p className="mt-1 text-sm text-muted-foreground [overflow-wrap:anywhere]">
            {t(`ContextMap.kind.${focus.kind}`)} · <bdi>{start.title ?? t('Agents.defaultName')}</bdi>
          </p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {focus && <Button asChild size="sm" variant="outline"><Link href="/workspace/map">
            <Network aria-hidden="true" />{t('ContextMap.workspace')}
          </Link></Button>}
          <Button asChild size="sm" variant="ghost"><Link href="/docs/map"><BookOpen aria-hidden="true" />{t('Site.guide')}</Link></Button>
        </div>
      </header>
      {focus&&scope.actorId===ownerId&&<Inspector owner={ownerId} focus={focus}/>}
      <ContextExplorer key={ownerId + ':' + (id ?? 'all')} data={data} focus={focus} />
      <p className="max-w-3xl text-sm leading-6 text-muted-foreground">{t('ContextMap.scope')}</p>
    </div>
  );
}
