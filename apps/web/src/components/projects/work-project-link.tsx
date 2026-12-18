import type { ProjectScope } from '@overdot/core';
import { FolderOpen } from 'lucide-react';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Button } from '@/components/ui/button';

export async function WorkProjectLink({ project }: { project: ProjectScope }) {
  const t = await getTranslations();
  return (
    <div className="my-2 flex flex-wrap items-center gap-2">
      <Button asChild size="sm" variant="outline">
        <Link href={`/workspace/projects/${project.projectId}`}><FolderOpen aria-hidden="true" />{t('Projects.backToProject')}</Link>
      </Button>
      {project.includeKnowledge && <span className="text-xs text-muted-foreground">{t('Knowledge.contextEnabled')}</span>}
    </div>
  );
}
