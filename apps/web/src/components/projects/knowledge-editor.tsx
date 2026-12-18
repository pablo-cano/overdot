'use client';
import {useDismissAction} from '@/components/ui/action-dialog';

import { knowledgeFieldsSchema, knowledgeKinds, projectLimits, resourceIdSchema, type ApiError, type KnowledgeEntry } from '@overdot/core';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { Choice } from '@/components/ui/choice';
import { Input, Label, Textarea } from '@/components/ui/fields';
import { mutate } from '@/lib/http-client';

export function KnowledgeEditor({ projectId, entry }: { projectId: string; entry?: KnowledgeEntry }) {
  const t = useTranslations();
  const dismiss=useDismissAction(); const router = useRouter();
  const [pending, setPending] = useState(false);
  const [source, setSource] = useState(entry?.source ?? '');
  const [status, setStatus] = useState<ApiError>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const values = knowledgeFieldsSchema.safeParse({ kind: fields.get('kind'), title: fields.get('title'), body: fields.get('body'), source });
    if (!values.success) { setStatus('invalid'); return; }
    setStatus(undefined);
    setPending(true);
    const path = `/api/projects/${projectId}/knowledge`;
    const result = entry
      ? await mutate('PATCH', `${path}/${entry.id}`, { ...values.data, version: entry.version }, resourceIdSchema)
      : await mutate('POST', path, values.data, resourceIdSchema);
    setPending(false);
    if ('error' in result) setStatus(result.error);
    else if (!entry) router.push(`/workspace/projects/${projectId}/knowledge/${result.data.id}`);
    else { dismiss(); router.refresh(); }
  }

  return (
    <form onSubmit={submit} className="grid min-w-0 content-start gap-4">
      <div className="grid gap-2">
        <Label htmlFor="knowledge-kind">{t('Knowledge.type')}</Label>
        <Choice id="knowledge-kind" name="kind" defaultValue={entry?.kind ?? 'memory'} items={knowledgeKinds.map((kind) => ({ value: kind, label: t(`Knowledge.kind.${kind}`) }))} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="knowledge-title">{t('Knowledge.title')}</Label>
        <Input id="knowledge-title" name="title" maxLength={projectLimits.knowledgeTitle} defaultValue={entry?.title} required />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="knowledge-body">{t('Knowledge.body')}</Label>
        <Textarea id="knowledge-body" name="body" maxLength={projectLimits.knowledgeBody} defaultValue={entry?.body} rows={6} required />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="knowledge-source">{t('Knowledge.source')}</Label>
        <Input id="knowledge-source" name="source" maxLength={projectLimits.knowledgeSource} autoComplete="off" value={source} onChange={(event) => setSource(event.target.value)} aria-describedby="knowledge-source-hint" required />
        <p id="knowledge-source-hint" className="text-xs leading-5 text-muted-foreground">{t('Knowledge.sourceHint')}</p>
      </div>
      <Button type="submit" disabled={pending} className="w-fit">{pending ? t('Settings.saving') : t(entry ? 'Knowledge.saveRevision' : 'Knowledge.save')}</Button>
      {status && <p role="alert" className="text-sm text-danger">{t(`Errors.${status}`)}</p>}
    </form>
  );
}

export function DeleteKnowledge({ projectId, entry }: { projectId: string; entry: Pick<KnowledgeEntry, 'id' | 'version'> }) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState<ApiError>();

  async function remove() {
    setPending(true);
    setStatus(undefined);
    const projectPath = `/workspace/projects/${projectId}`;
    const result = await mutate('DELETE', `/api/projects/${projectId}/knowledge/${entry.id}`, { version: entry.version }, resourceIdSchema);
    if ('error' in result) { setStatus(result.error); setPending(false); }
    else { router.replace(projectPath+"#knowledge"); router.refresh(); }
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild><Button type="button" variant="outline" className="mt-4 text-danger">{t('Knowledge.delete')}</Button></AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>{t('Knowledge.delete')}</AlertDialogTitle><AlertDialogDescription>{t('Knowledge.deleteHint')}</AlertDialogDescription></AlertDialogHeader>
        {status && <p role="alert" className="text-sm text-danger">{t(`Errors.${status}`)}</p>}
        <AlertDialogFooter><AlertDialogCancel disabled={pending}>{t('Common.cancel')}</AlertDialogCancel><Button type="button" variant="outline" disabled={pending} onClick={remove} className="text-danger">{t('Knowledge.confirmDelete')}</Button></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
