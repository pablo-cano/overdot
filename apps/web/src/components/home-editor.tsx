'use client';

import { defaultHome, homeForLocale, homeLimits, homeSchema, homeUpdateSchema, locales, storedHomeSchema, type HomeContent, type HomeUpdate } from '@overdot/core';
import { Eye, Check, RotateCcw } from 'lucide-react';
import { NextIntlClientProvider, useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { post } from '@/lib/http-client';
import { LanguageMenu } from './preference-menu';
import { HomePanel } from './community-home';
import { ActionDialog } from './ui/action-dialog';
import { Button } from './ui/button';
import { Input, Label, Textarea } from './ui/fields';

export function HomeEditor({ initial, invite, previews }: {
  initial: HomeUpdate; invite: boolean; previews: Record<string, Record<string, Record<string, string>>>;
}) {
  const t = useTranslations('Portal');
  const router = useRouter();
  const common = useTranslations();
  const [live, setLive] = useState<HomeUpdate | 'loading' | 'failed'>();
  async function viewCurrent() {
    setLive('loading');
    try {
      const result = await fetch('/api/admin/home', { cache: 'no-store' });
      if (!result.ok) throw Error();
      setLive(homeUpdateSchema.parse(await result.json()));
    } catch { setLive('failed'); }
  }
  const [saved, setSaved] = useState(initial);
  const [content, setContent] = useState(initial.content);
  const [locale, setLocale] = useState(useLocale());
  const draft = homeForLocale(content, locale);
  function setDraft(value: HomeContent) {
    setContent(previous => ({ ...previous, translations: { ...previous.translations, [locale]: value } }));
    setState(undefined);
  }
  const [state, setState] = useState<'publishing' | 'published' | 'conflict' | 'failed' | 'invalidHelp'>();
  const pending = state === 'publishing';
  const changed = locales.some(language => homeSchema.keyof().options.some(key =>
    homeForLocale(content, language)[key] !== homeForLocale(saved.content, language)[key]));
  const published = live && typeof live !== 'string' ? homeForLocale(live.content, locale) : null;

  async function publish(event: FormEvent) {
    event.preventDefault();
    const parsed = storedHomeSchema.safeParse(content);
    if (!parsed.success) {
      const invalid = locales.find(language => !homeSchema.safeParse(homeForLocale(content, language)).success);
      if (invalid) setLocale(invalid);
      return setState('invalidHelp');
    }
    setState('publishing');
    const result = await post('/api/admin/home', { content: parsed.data, revision: saved.revision }, homeUpdateSchema);
    if ('error' in result) return setState(result.error === 'revisionConflict' ? 'conflict' : 'failed');
    setSaved(result.data);
    setContent(result.data.content);
    setState('published');
    router.refresh();
  }

  return (
    <div className="grid min-w-0 items-start gap-6 min-[1450px]:grid-cols-[minmax(19rem,0.8fr)_1fr]">
      <form noValidate onSubmit={publish} className="grid min-w-0 gap-4">
        <fieldset disabled={pending} className="grid min-w-0 gap-4" onChange={() => setState(undefined)}>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-sidebar/60 py-1.5 pr-1.5 pl-3 text-sm font-medium">
            {t('editLanguage')}
            <LanguageMenu fullName locale={locale} language={t('editLanguage')} pending={pending}
              onLanguage={value => { setLocale(value); setState(undefined); }} />
          </div>
          {(['name', 'headline', 'message', 'notice', 'help'] as const).map((field) => {
            const Field = field === 'message' ? Textarea : Input;
            return <div key={field} className="grid gap-1.5">
              <Label htmlFor={field}>{t(field)}</Label>
              <Field id={field} maxLength={homeLimits[field]} value={draft[field]} lang={locale} dir="auto"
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
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <h3 className="font-semibold">{t('preview')}</h3>
          <ActionDialog wide label={t('view')} trigger={<><Eye />{t('view')}</>}
            onOpenChange={open => { if (open) void viewCurrent(); }}>
            {live === 'failed' ? <p role="alert">{common('Errors.unexpected')}</p> :
              !published ? <p role="status">{common('InstallationAssistant.waiting')}</p> :
              <div className="grid gap-5" lang={locale}>
                <strong dir="auto">{published.name || 'Overdot Community'}</strong>
                <NextIntlClientProvider locale={locale} messages={previews[locale]}>
                  <HomePanel content={published} signedIn />
                </NextIntlClientProvider>
              </div>}
          </ActionDialog>
        </div>
        <div className="min-w-0 rounded-2xl border bg-background p-5" lang={locale}>
          <NextIntlClientProvider locale={locale} messages={previews[locale]}>
            <HomePanel content={draft} invite={invite} preview />
          </NextIntlClientProvider>
        </div>
      </section>
    </div>
  );
}
