'use client';
import {LocalDraft} from './local-draft';

import { languageOptions } from '@overdot/core';

import { Globe2, Languages, LogOut, Palette } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type FormEvent, type ReactNode, useState, useTransition } from 'react';
import { type Preferences } from '@/i18n/preferences';
import { savePreferences } from '@/i18n/actions';
import { authClient } from '@/lib/auth-client';
import {
  AlertDialog, AlertDialogTrigger, AlertDialogContent, AlertDialogTitle, AlertDialogDescription,
  AlertDialogCancel, AlertDialogFooter, AlertDialogHeader,
} from './ui/alert-dialog';
import { Button } from './ui/button';
import { Label } from './ui/fields';
import { Choice } from './ui/choice';
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from './ui/combobox';

const timeZones = Intl.supportedValuesOf('timeZone');

function PreferenceRow({ id, label, icon, children }: { id: string; label: string; icon: ReactNode; children: ReactNode }) {
  return <div className="grid min-w-0 grid-cols-1 items-center gap-2 border-b border-border pb-3 sm:grid-cols-[minmax(0,1fr)_minmax(10rem,15rem)] sm:gap-4">
    <div className="flex min-w-0 items-center gap-2.5"><span className="grid size-8 shrink-0 place-items-center rounded-lg bg-sidebar text-muted-foreground [&>svg]:size-4">{icon}</span><Label htmlFor={id}>{label}</Label></div>
    {children}
  </div>;
}

export function SettingsForm({ preferences }: { preferences: Preferences }) {
  const t = useTranslations();
  const [pending, startTransition] = useTransition();
  const [timeZone, setTimeZone] = useState(preferences.timeZone ?? '');
  const [status, setStatus] = useState<'saved' | 'timeZoneInvalid' | 'unexpected'>();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setStatus(undefined);
    startTransition(async () => {
      try {
        const saved = await savePreferences({ locale: String(data.get('locale')), theme: String(data.get('theme')), timeZone });
        setStatus(saved ? 'saved' : 'timeZoneInvalid');
      } catch {
        setStatus('unexpected');
      }
    });
  }

  return (
    <form noValidate onSubmit={submit} className="grid min-w-0 gap-3" aria-labelledby="workspace-preferences-heading">
      <h3 id="workspace-preferences-heading" className="text-base font-semibold tracking-tight">{t('Settings.preferences')}</h3>
      <PreferenceRow id="locale" label={t('Common.language')} icon={<Languages aria-hidden="true" />}>
        <Choice key={preferences.locale} id="locale" name="locale" defaultValue={preferences.locale} items={languageOptions} />
      </PreferenceRow>
      <PreferenceRow id="theme" label={t('Settings.theme')} icon={<Palette aria-hidden="true" />}>
        <Choice key={preferences.theme} id="theme" name="theme" defaultValue={preferences.theme} items={(['system', 'light', 'dark'] as const).map((theme) => ({ value: theme, label: t(`Settings.${theme}`) }))} />
      </PreferenceRow>
      <PreferenceRow id="timezone" label={t('Settings.timeZone')} icon={<Globe2 aria-hidden="true" />}>
        <Combobox items={timeZones} value={timeZones.includes(timeZone) ? timeZone : null} inputValue={timeZone} onInputValueChange={(value, details) => { if (details.reason === 'input-change') setTimeZone(value); }} onValueChange={(value) => { if (value) setTimeZone(value); }}>
          <ComboboxInput id="timezone" maxLength={64} aria-describedby="timezone-hint" aria-invalid={status === 'timeZoneInvalid'} spellCheck={false} autoComplete="off" />
          <ComboboxContent><ComboboxEmpty>{t('Common.noOptions')}</ComboboxEmpty><ComboboxList>{(value: string) => <ComboboxItem key={value} value={value}>{value}</ComboboxItem>}</ComboboxList></ComboboxContent>
        </Combobox>
        <p id="timezone-hint" className="text-xs leading-5 text-muted-foreground sm:col-span-2">{t('Settings.timeZoneHint')}</p>
      </PreferenceRow>
      <LocalDraft slot="preferences:zone" value={timeZone} disabled={pending} restore={value=>{
        if(!timeZones.includes(value))return false;
        setTimeZone(value);return true;
      }}/>
      <Button type="submit" disabled={pending} className="w-fit">{t(pending ? 'Settings.saving' : 'Settings.save')}</Button>
      {status === 'saved' && <p role="status" className="text-sm text-brand-accent">{t('Settings.saved')}</p>}
      {status && status !== 'saved' && <p role="alert" className="text-sm text-danger">{t(status === 'unexpected' ? 'Errors.unexpected' : 'Settings.timeZoneInvalid')}</p>}
    </form>
  );
}

export function SignOutButton({ compactLabel }: { compactLabel?: string }) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  async function signOut() {
    setPending(true);
    setFailed(false);
    try {
      const result = await authClient.signOut();
      if (!result.error) {
        router.replace('/sign-in');
        router.refresh();
        return;
      }
      setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }
  return (
    <AlertDialog onOpenChange={() => setFailed(false)}>
      <AlertDialogTrigger asChild>
        <Button type="button" variant={compactLabel ? 'ghost' : 'outline'} size={compactLabel ? 'icon' : 'default'}
          className={compactLabel ? 'size-9' : undefined} aria-label={compactLabel} title={compactLabel} disabled={pending}>
          <LogOut aria-hidden="true" />{!compactLabel && t('Auth.signOut')}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent className="rounded-2xl" onEscapeKeyDown={event => { if (pending) event.preventDefault(); }}>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('Welcome.signOut')}</AlertDialogTitle>
          <AlertDialogDescription>{t('Welcome.signOutText')}</AlertDialogDescription>
        </AlertDialogHeader>
        {failed && <p role="alert" className="text-sm text-danger">{t('Errors.unexpected')}</p>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>{t('Common.cancel')}</AlertDialogCancel>
          <Button type="button" disabled={pending} onClick={signOut}><LogOut />{t('Auth.signOut')}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
