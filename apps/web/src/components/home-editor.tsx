'use client';

import { defaultHome, homeLimits, homeSchema, homeUpdateSchema, type HomeUpdate } from '@overdot/core';
import { ArrowUpRight, Check, RotateCcw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { post } from '@/lib/http-client';
import { HomePanel } from './community-home';
import { Button } from './ui/button';
import { Input, Label, Textarea } from './ui/fields';

export function HomeEditor({ initial, invite }: { initial: HomeUpdate; invite: boolean }) {
  const t = useTranslations('Portal');
  const router = useRouter();
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial.content);
  const [state, setState] = useState<'publishing' | 'published' | 'conflict' | 'failed' | 'invalidHelp'>();
  const pending = state === 'publishing';
  const changed = homeSchema.keyof().options.some((key) => draft[key] !== saved.content[key]);

  async function publish(event: FormEvent) {
    event.preventDefault();
    const parsed = homeSchema.safeParse(draft);
    if (!parsed.success) return setState('invalidHelp');
    setState('publishing');
    const result = await post('/api/admin/home', { content: parsed.data, revision: saved.revision }, homeUpdateSchema);
    if ('error' in result) return setState(result.error === 'revisionConflict' ? 'conflict' : 'failed');
    setSaved(result.data);
    setDraft(result.data.content);
    setState('published');
    router.refresh();
  }

  return (
    <div className="grid min-w-0 items-start gap-6 min-[1450px]:grid-cols-[minmax(19rem,0.8fr)_1fr]">
      <form noValidate onSubmit={publish} className="grid min-w-0 gap-4">
        <fieldset disabled={pending} className="grid min-w-0 gap-4" onChange={() => setState(undefined)}>
          {(['name', 'headline', 'message', 'notice', 'help'] as const).map((field) => {
            const Field = field === 'message' ? Textarea : Input;
            return <div key={field} className="grid gap-1.5">
              <Label htmlFor={field}>{t(field)}</Label>
              <Field id={field} maxLength={homeLimits[field]} value={draft[field]} dir="auto"
                type={field === 'help' ? 'url' : 'text'}
                onChange={(event) => setDraft({ ...draft, [field]: event.target.value })} />
            </div>;
          })}
          <fieldset className="flex flex-wrap gap-2">
            <legend className="mb-2 text-sm font-semibold">{t('design')}</legend>
            {homeSchema.shape.design.options.map((design) => (
              <label key={design} className="flex cursor-pointer items-center gap-2 rounded-full border px-3 py-2 text-sm has-checked:bg-sidebar">
                <input type="radio" name="design" className="accent-primary" checked={design === draft.design}
                  onChange={() => setDraft({ ...draft, design })} />{t(design)}
              </label>
            ))}
          </fieldset>
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <Button disabled={pending || !changed} type="submit"><Check />{t('publish')}</Button>
          <Button disabled={pending} type="button" variant="outline" onClick={() => { setDraft(defaultHome); setState(undefined); }}>
            <RotateCcw />{t('restore')}
          </Button>
        </div>
        {state && <p className="text-sm" role={pending || state === 'published' ? 'status' : 'alert'}>{t(state)}</p>}
      </form>
      <section className="grid min-w-0 gap-3">
        <div className="flex flex-wrap justify-between gap-2 text-sm">
          <h3 className="font-semibold">{t('preview')}</h3>
          <a href="/" className="inline-flex items-center gap-1 hover:underline" target="_blank" rel="noopener noreferrer">
            {t('view')}<ArrowUpRight className="size-4" />
          </a>
        </div>
        <div className="min-w-0 rounded-2xl border bg-background p-5"><HomePanel content={draft} invite={invite} preview /></div>
      </section>
    </div>
  );
}
