import { ActionDialog } from '@/components/ui/action-dialog';
import { ProjectMark } from '@/components/workspace-nav';
import { idSchema, mayManage } from '@overdot/core';
import { projectRepository } from '@overdot/db/workspace';
import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { PageLinks } from '@/components/projects/page-links';
import { ProjectEditor } from '@/components/projects/project-editor';
import { getDatabase, requireWorkspace } from '@/server/context';

const path = '/workspace/projects';

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<{ before?: string | string[] }> }) {
  const [{ ownerId, scope, repository }, { before }, t] = await Promise.all([requireWorkspace(), searchParams, getTranslations('Projects')]);
  const agents=await repository.listAgents();
  const cursor = idSchema.optional().safeParse(before);
  if (!cursor.success) notFound();
  const { projects, olderThan } = await projectRepository(getDatabase(), ownerId).list(cursor.data);
  return (
    <div className="mx-auto max-w-230 px-5 py-9 sm:px-8 sm:py-14">
      <h1 className="text-4xl font-bold tracking-[-0.06em]">{t('headline')}</h1>
      <p className="mt-2 mb-7 text-muted-foreground">{t('intro')}</p>
      <div className="grid gap-5">
        {mayManage(scope) && <ActionDialog primary label={t('new')}><ProjectEditor /></ActionDialog>}
        <section aria-labelledby="owned-projects" className="min-w-0 rounded-2xl border border-border bg-sidebar p-5 sm:p-6">
          <h2 id="owned-projects" className="text-xl font-semibold tracking-tight">{t('owned')}</h2>
          {projects.length ? (
            <ul className="mt-4 grid gap-2">
              {projects.map(({ id, name, objective, members }) => (
                <li key={id}>
                  <Link prefetch={false} href={`${path}/${id}`} className="group flex items-start gap-3 rounded-xl border border-border bg-card p-3 hover:border-input">
                    <ProjectMark agents={agents} members={members}/>
                    <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                      <p dir="auto" className="font-semibold group-hover:underline">{name}</p>
                      {objective && <p dir="auto" className="line-clamp-2 text-sm text-muted-foreground">{objective}</p>}
                    </div>
                    <ArrowUpRight className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className="mt-3 text-sm text-muted-foreground">{t('empty')}</p>}
          <PageLinks latest={before ? path : undefined} older={olderThan ? `${path}?before=${olderThan}` : undefined} />
        </section>
      </div>
    </div>
  );
}
