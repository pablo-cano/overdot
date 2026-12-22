'use client';
import {useDismissAction} from '@/components/ui/action-dialog';

import { projectFieldsSchema, projectLimits, resourceIdSchema, type ApiError, type ProjectFields } from '@overdot/core';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input, Label, Textarea } from '@/components/ui/fields';
import { mutate } from '@/lib/http-client';

export function ProjectEditor({ project,initialName,onCreated }: { initialName?:string; onCreated?:(id:string,name:string)=>void; project?: ProjectFields & { id: string } }) {
  const t = useTranslations();
  const dismiss=useDismissAction(); const router = useRouter();
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState<ApiError | 'saved'>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const values = projectFieldsSchema.safeParse({ name: fields.get('name'), objective: fields.get('objective') });
    if (!values.success) { setStatus('invalid'); return; }
    setStatus(undefined);
    setPending(true);
    const result = await mutate(project ? 'PATCH' : 'POST', project ? `/api/projects/${project.id}` : '/api/projects', values.data, resourceIdSchema);
    if ('error' in result) setStatus(result.error);
    else {
      if (project) dismiss();
      else if(onCreated)onCreated(result.data.id,values.data.name);
      else router.push(`/workspace/projects/${result.data.id}`);
      router.refresh();
    }
    setPending(false);
  }

  return (
    <form onSubmit={submit} className="grid min-w-0 content-start gap-4">
      <div className="grid gap-2">
        <Label htmlFor="project-name">{t('Projects.name')}</Label>
        <Input id="project-name" name="name" maxLength={projectLimits.name} defaultValue={project?.name??initialName} required />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="project-objective">{t('Projects.objective')}</Label>
        <Textarea id="project-objective" name="objective" maxLength={projectLimits.objective} defaultValue={project?.objective} />
      </div>
      <Button type="submit" disabled={pending} className="w-fit">{pending ? t('Settings.saving') : t(project ? 'Projects.save' : 'Projects.create')}</Button>
      {status === 'saved' && <p role="status" className="text-sm text-brand-accent">{t('Projects.saved')}</p>}
      {status && status !== 'saved' && <p role="alert" className="text-sm text-danger">{t(`Errors.${status}`)}</p>}
    </form>
  );
}
