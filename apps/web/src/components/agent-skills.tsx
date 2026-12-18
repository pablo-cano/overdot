'use client';
import { ActionDialog } from '@/components/ui/action-dialog';

import { type ApiError, type SkillAssignment, type SkillRevision, skillAssignmentsReceiptSchema, skillDefinitionSchema, skillLimits, skillRevisionSchema } from '@overdot/core';
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { mutate } from '@/lib/http-client';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Checkbox } from './ui/checkbox';
import { SearchChoice } from './ui/choice';
import { Input, Label, Textarea } from './ui/fields';

type AssignmentSet = { version: number; items: SkillAssignment[] };
const toPin = ({ skillId, revision, enabled }: SkillAssignment) => ({ skillId, revision, enabled });

function SkillEditor({ skill, close, saved }: { skill?: SkillRevision; close: () => void; saved: (item: SkillRevision) => void }) {
  const t = useTranslations();
  const [name, setName] = useState(skill?.name ?? '');
  const [instructions, setInstructions] = useState(skill?.instructions ?? '');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = skillDefinitionSchema.safeParse({ name, instructions });
    if (!form.success) { setError('invalid'); return; }
    setError(undefined);
    setPending(true);
    const result = skill ? await mutate('PATCH', `/api/skills/${skill.skillId}`, { ...form.data, expectedRevision: skill.revision }, skillRevisionSchema)
      : await mutate('POST', '/api/skills', form.data, skillRevisionSchema);
    setPending(false);
    if ('error' in result) setError(result.error);
    else saved(result.data);
  }

  return <ActionDialog open external busy={pending} label={t(skill ? 'AgentSkills.edit' : 'AgentSkills.create')} onOpenChange={v=>{if(!v) close()}}>
    <form onSubmit={submit} className="space-y-3">
    <fieldset disabled={pending} className="grid min-w-0 gap-2">
      <Label htmlFor="skill-name">{t('AgentSkills.name')}</Label>
      <Input id="skill-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={skillLimits.name} required />
      <Label htmlFor="skill-text">{t('AgentSkills.instructions')}</Label>
      <Textarea id="skill-text" dir="auto" value={instructions} onChange={(event) => setInstructions(event.target.value)} maxLength={skillLimits.instructions} required aria-describedby="skill-text-count" className="min-h-28 resize-y" />
      <p id="skill-text-count" className="text-xs text-muted-foreground">{t('Agents.length', { count: instructions.length, limit: skillLimits.instructions })}</p>
    </fieldset>
    <div className="flex flex-wrap gap-2"><Button type="submit" disabled={pending}>{t(pending ? 'Agents.saving' : skill ? 'AgentSkills.saveRevision' : 'AgentSkills.saveSkill')}</Button>
      <Button type="button" variant="outline" disabled={pending} onClick={close}>{t('AgentSkills.cancel')}</Button></div>
    {error && <p role="alert" className="text-sm text-danger">{t(`Errors.${error}`)}</p>}
  </form></ActionDialog>;
}

export function AgentSkills({ id, assignments, version, library, manage }: { id: string; assignments: SkillAssignment[]; version: number; library: SkillRevision[]; manage: boolean }) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [committed, setCommitted] = useState<AssignmentSet>();
  const [draft, setDraft] = useState<AssignmentSet>();
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState<ApiError | 'saved'>();
  const [catalogChanges, setCatalogChanges] = useState<SkillRevision[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [editor, setEditor] = useState<SkillRevision | 'new'>();
  const [librarySaved, setLibrarySaved] = useState<SkillRevision>();
  const current = committed && committed.version >= version ? committed : { version, items: assignments };
  const { items, version: expectedVersion } = draft ?? current;
  const dirty = JSON.stringify(items.map(toPin)) !== JSON.stringify(current.items.map(toPin));
  const catalog = new Map(library.map((skill) => [skill.skillId, skill]));
  for (const skill of catalogChanges) if ((catalog.get(skill.skillId)?.revision ?? 0) < skill.revision) catalog.set(skill.skillId, skill);
  const selected = catalog.get(selectedId);
  const full = items.length >= skillLimits.assignments;

  function update(items: SkillAssignment[]) {
    setDraft({ version: expectedVersion, items });
    setStatus(undefined);
  }

  function move(from: number, to: number) {
    if (to < 0 || to >= items.length) return;
    const reordered = items.slice();
    reordered.splice(to, 0, reordered.splice(from, 1)[0]!);
    update(reordered);
  }

  async function save() {
    if (pending) return;
    setPending(true);
    setStatus(undefined);
    const result = await mutate('PUT', `/api/agents/${id}/skills`, { expectedVersion, assignments: items.map(toPin) }, skillAssignmentsReceiptSchema);
    setPending(false);
    if ('error' in result) {
      setStatus(result.error);
      if (result.error === 'revisionConflict') router.refresh();
    } else {
      setCommitted({ version: result.data.version, items });
      setDraft(undefined);
      setStatus('saved');
      router.refresh();
    }
  }

  function acceptRevision(item: SkillRevision) {
    setCatalogChanges((prior) => [...prior.filter(({ skillId }) => skillId !== item.skillId), item]);
    setSelectedId(item.skillId);
    setLibrarySaved(item);
    setEditor(undefined);
    router.refresh();
  }

  return <div className="grid min-w-0 items-start gap-6 rounded-2xl border bg-card p-4 sm:p-7">
    <section aria-labelledby="assigned-skills" className="grid min-w-0 gap-4">
      <header className="space-y-1.5">
        <h2 id="assigned-skills" className="text-xl font-semibold tracking-tight">{t('AgentSkills.assigned')}</h2>
        <p className="text-sm text-muted-foreground">{t('AgentSkills.hint')}</p>
        <p className="text-xs text-muted-foreground">{t('AgentSkills.scope')}</p>
      </header>
      {items.length === 0 ? <p className="rounded-[10px] border bg-sidebar p-4 text-sm text-muted-foreground">{t('AgentSkills.empty')}</p> : <ol className="grid min-w-0 gap-2">
        {items.map((item, index) => {
          const latest = catalog.get(item.skillId);
          const newer = latest && latest.revision > item.revision ? latest : undefined;
          return <li key={item.skillId} className="grid min-w-0 gap-3 rounded-xl border p-3 sm:p-4">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-muted text-xs font-medium tabular-nums" aria-hidden="true">{(index + 1).toLocaleString(locale)}</span>
                <h3 dir="auto" className="min-w-0 font-semibold [overflow-wrap:anywhere]">{item.name}</h3>
                <Badge variant="outline">{t('AgentSkills.revision', { number: item.revision })}</Badge>
                {!manage && <Badge variant="outline">{t(item.enabled ? 'AgentSkills.enabled' : 'AgentSkills.disabled')}</Badge>}
              </div>
              {manage && <label className="flex min-w-0 items-center gap-2 text-sm">
                <Checkbox aria-label={t('AgentSkills.enableNamed', { name: item.name })} checked={item.enabled} disabled={pending} onCheckedChange={(checked) => update(items.map((entry) => entry.skillId === item.skillId ? { ...entry, enabled: checked === true } : entry))} />
                {t(item.enabled ? 'AgentSkills.enabled' : 'AgentSkills.disabled')}
              </label>}
            </div>
            <details className="min-w-0 text-sm">
              <summary className="w-fit cursor-pointer font-medium">{t('AgentSkills.viewInstructions')}</summary>
              <p dir="auto" className="mt-2 whitespace-pre-wrap rounded-lg bg-muted p-3 [overflow-wrap:anywhere]">{item.instructions}</p>
            </details>
            {manage && <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="icon" variant="outline" aria-label={t('AgentSkills.up', { name: item.name })} disabled={pending} aria-disabled={index === 0} onClick={() => move(index, index - 1)} className="aria-disabled:opacity-55"><ArrowUp aria-hidden="true" /></Button>
              <Button type="button" size="icon" variant="outline" aria-label={t('AgentSkills.down', { name: item.name })} disabled={pending} aria-disabled={index === items.length - 1} onClick={() => move(index, index + 1)} className="aria-disabled:opacity-55"><ArrowDown aria-hidden="true" /></Button>
              <Button type="button" variant="ghost" aria-label={t('AgentSkills.removeNamed', { name: item.name })} disabled={pending} onClick={() => update(items.filter(({ skillId }) => skillId !== item.skillId))}><X aria-hidden="true" />{t('AgentSkills.remove')}</Button>
              {newer && <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => update(items.map((entry) => entry.skillId === newer.skillId ? { ...newer, enabled: entry.enabled } : entry))}>{t('AgentSkills.pin', { number: newer.revision })}</Button>}
            </div>}
          </li>;
        })}
      </ol>}
      {manage && <div className="flex flex-wrap items-center gap-2 border-t pt-4">
        <Button type="button" disabled={!dirty || pending} onClick={() => void save()}>{t(pending ? 'Agents.saving' : 'AgentSkills.saveAssignments')}</Button>
        {(dirty || status === 'revisionConflict') && <Button type="button" variant="outline" disabled={pending} onClick={() => { setDraft(undefined); setStatus(undefined); }}>{t('Agents.discard')}</Button>}
        <p className="text-xs text-muted-foreground">{t('AgentSkills.assignmentLimit', { count: items.length, limit: skillLimits.assignments })}</p>
        {dirty && !status && <p className="text-xs text-muted-foreground">{t('Agents.unsaved')}</p>}
      </div>}
      {status && <p role={status === 'saved' ? 'status' : 'alert'} className={`text-sm ${status === 'saved' ? '' : 'text-danger'}`}>{t(status === 'saved' ? 'AgentSkills.savedAssignments' : `Errors.${status}`)}</p>}
    </section>
    {manage && <section aria-labelledby="skill-library" className="grid min-w-0 gap-3 border-t pt-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="skill-library" className="text-base font-semibold tracking-tight">{t('AgentSkills.library')}</h2>
        <Button type="button" variant="outline" disabled={!!editor || catalog.size >= skillLimits.catalog} onClick={() => { setLibrarySaved(undefined); setEditor('new'); }}><Plus aria-hidden="true" />{t('AgentSkills.create')}</Button>
      </div>
      <p className="text-sm text-muted-foreground">{t('AgentSkills.libraryHint')}</p>
      {catalog.size >= skillLimits.catalog && <p className="text-sm text-muted-foreground">{t('AgentSkills.libraryFull', { limit: skillLimits.catalog })}</p>}
      {!!catalog.size && <div className="grid min-w-0 gap-2">
        <Label htmlFor="skill-picker">{t('AgentSkills.choose')}</Label>
        <SearchChoice id="skill-picker" value={selectedId} onChange={setSelectedId} disabled={!!editor} items={[...catalog.values()].sort((a, b) => a.name.localeCompare(b.name, locale)).map(({ skillId, name, revision }) => ({ value: skillId, label: t('AgentSkills.option', { name, number: revision }) }))} />
        {selected && <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" disabled={pending || full || !!editor || items.some(({ skillId }) => skillId === selected.skillId)} onClick={() => update([...items, { ...selected, enabled: true }])}>{t('AgentSkills.attach')}</Button>
          <Button type="button" size="sm" variant="outline" disabled={!!editor} onClick={() => { setLibrarySaved(undefined); setEditor(selected); }}>{t('AgentSkills.edit')}</Button>
        </div>}
      </div>}
      {editor && <SkillEditor skill={editor === 'new' ? undefined : editor} close={() => { setEditor(undefined); router.refresh(); }} saved={acceptRevision} />}
      {librarySaved && <p role="status" className="text-sm">{t('AgentSkills.savedRevision', { number: librarySaved.revision })}</p>}
      {selected && !editor && <details className="min-w-0 text-sm"><summary className="w-fit cursor-pointer font-medium">{t('AgentSkills.viewLatest')}</summary>
        <p dir="auto" className="mt-2 whitespace-pre-wrap rounded-lg bg-muted p-3 [overflow-wrap:anywhere]">{selected.instructions}</p>
      </details>}
    </section>}
  </div>;
}
