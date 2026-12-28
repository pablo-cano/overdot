'use client';

import {FirstGoal} from './first-goal';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, KeyRound, LoaderCircle, Sparkles,ChartColumn,FolderOpen } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { z } from 'zod';
import { post } from '@/lib/http-client';
import { ActionDialog } from '../ui/action-dialog';
import { Button } from '../ui/button';
import { ChangeView,useDotView } from '../dot/view';
import { Dots } from './dots';

type Step = 'welcome' | 'key' | 'check' | 'ready';
const steps: Step[] = ['welcome', 'key', 'check', 'ready'];
const status = z.object({
  provider: z.object({ connection: z.string(), credentialPresent: z.boolean(), requested: z.number(), processed: z.number() }),
});

function remember(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch {}
}

export function FirstModel({ projects,personal, account, operator, setup, desktop }: {
  projects:import('./invoice').Destinations;personal?:boolean; account: string; operator: boolean; setup: boolean; desktop: boolean;
}) {
  const t = useTranslations();
  const {simple}=useDotView();
  const key = 'overdot.welcome.v1.' + account + (operator ? '.owner' : '.member');
  const [open, toggle] = useState(false);
  const [step, move] = useState<Step>('welcome');
  const [failed, fail] = useState(false);
  const [busy, wait] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const check = useRef<AbortController | null>(null);
  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem(key); } catch {}
    if (operator && saved === 'check') move('check');
    toggle(saved !== 'later');
    return () => check.current?.abort();
  }, [key, operator]);
  useEffect(() => { if (open) heading.current?.focus(); }, [open, step]);
  function change(visible: boolean) {
    if (busy && step === 'ready') return;
    if (!visible) {
      check.current?.abort();
      wait(false);
      fail(false);
      remember(key, 'later');
      move('welcome');
    }
    toggle(visible);
  }
  function next(value: Step) {
    fail(false);
    move(value);
  }
  async function verify() {
    if (busy) return;
    const controller = new AbortController();
    check.current = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(24000)]);
    wait(true);
    fail(false);
    try {
      const queued = await post('/api/admin/models', { providerId: 'openrouter', action: 'refresh' },
        z.object({ saved: z.literal(true) }), false, signal);
      if ('error' in queued && queued.error !== 'busy') throw Error();
      while (!signal.aborted) {
        const response = await fetch('/api/admin/models?provider=openrouter', { cache: 'no-store', signal });
        if (!response.ok) throw Error();
        const { provider } = status.parse(await response.json());
        if (provider.requested === provider.processed) {
          if (!provider.credentialPresent || provider.connection !== 'ready') throw Error();
          if (!signal.aborted) next('ready');
          return;
        }
        await new Promise(resolve => setTimeout(resolve, 950));
      }
      throw Error();
    } catch { if (!controller.signal.aborted) fail(true); }
    finally { if (!controller.signal.aborted) wait(false); }
  }
  async function activate() {
    if (busy) return;
    wait(true);
    const result = await post('/api/admin/models/free', { enable: true }, z.object({ id: z.uuid() }),
      false, AbortSignal.timeout(15000));
    if ('error' in result) { fail(true); wait(false); return; }
    remember(key, 'later');
    window.location.assign('/workspace?agent=' + result.data.id);
  }
  const linkStyle = 'inline-flex items-center justify-center gap-1 text-sm font-medium underline underline-offset-4';
  const position = steps.indexOf(step);
  return (
    <div className="my-3 text-center">
      <Button type="button" className="rounded-full" variant="outline" aria-haspopup="dialog" data-welcome="reopen"
        onClick={() => change(true)}><Sparkles className="text-violet-500" />{t('Welcome.guide')}</Button>
      <ActionDialog external open={open} onOpenChange={change} busy={busy && step === 'ready'} label={t(step==='welcome'?'Welcome.welcome':'Welcome.guide')}>
        <div className="grid min-w-0 grid-cols-1 gap-4 text-center [&_button]:h-auto [&_button]:min-h-11 [&_button]:whitespace-normal [overflow-wrap:anywhere]" data-welcome={step}>
          {operator && <div className="flex justify-center gap-1.5" aria-hidden="true">
            {steps.map((key, i) => <span key={key} className={'h-1 w-10 rounded-full ' + (i <= position ? 'bg-violet-500' : 'bg-sidebar')} />)}
          </div>}
          <div className="grid place-items-center overflow-hidden rounded-2xl bg-linear-to-br from-blue-400/10 via-violet-400/10 to-orange-400/10 pt-2">
            <div className="[zoom:.88]"><Dots /></div>
          </div>
          <h2 tabIndex={-1} ref={heading} className="text-2xl leading-tight font-semibold tracking-tight text-balance outline-none">
            {step==='welcome'?t('StartHere.choose'):t(`Welcome.${step}`)}
          </h2>
          <p className="text-sm leading-6 text-pretty text-muted-foreground">
            {step === 'welcome' ? t(operator || setup ? 'Welcome.intro' : 'Welcome.access') :
              step === 'key' ? t('Welcome.keyText') : step === 'ready' ? t('Welcome.consent') :
              t(desktop ? 'Welcome.local' : 'Welcome.host')}
          </p>
          {personal&&step==='welcome'&&<div data-first-paths="" className="grid min-w-0 grid-cols-1 gap-3 text-start">
            <Link href="/workspace/atlas?sample=weekly" onClick={()=>change(false)} className="flex items-center gap-3 rounded-2xl bg-teal-800 p-4 text-white hover:bg-teal-900 focus-visible:ring-2">
              <ChartColumn className="shrink-0"/><span className="grid gap-1"><strong>{t('StartHere.preview')}</strong>
              <span className="text-sm text-teal-50">{t('StartHere.previewHint')}</span></span><ArrowRight className="ms-auto shrink-0"/>
            </Link>
            <details className="rounded-2xl border p-4 open:bg-sidebar/40">
              <summary className="cursor-pointer font-semibold"><FolderOpen className="mx-2 inline size-5"/>{t('StartHere.work')}</summary>
              <div className="mt-4"><FirstGoal projects={projects} storage={key+'.goal'} close={()=>change(false)}/></div>
            </details>
          </div>}
          {operator && step === 'welcome' && <>
            <Button variant="outline" className="h-auto min-h-12 rounded-2xl whitespace-normal" onClick={() => next('key')}>
              {t('Welcome.connect')}<ArrowRight />
            </Button>
            <Link href="/workspace/admin" className={linkStyle}>{t('Welcome.other')}</Link>
          </>}
          {!operator && setup && <Button asChild><Link href="/workspace/setup">{t('Setup.start')}<ArrowRight /></Link></Button>}
          {step === 'key' && <>
            <p className="text-sm text-muted-foreground">{t('SetupGuide.freeHint')}</p>
            <div className="flex flex-wrap justify-center gap-4">
              <a className={linkStyle} href="https://openrouter.ai/settings/keys" rel="noreferrer" target="_blank">
                {t('Welcome.openKeys')}<ArrowUpRight className="size-4" />
              </a>
              <a className={linkStyle} href="https://openrouter.ai/pricing" rel="noreferrer" target="_blank">{t('SetupGuide.prices')}</a>
            </div>
            <Button className="rounded-full" onClick={() => next('check')}>{t('SetupGuide.next')}<ArrowRight /></Button>
          </>}
          {step === 'check' && <>
            {desktop && <Button variant="outline" disabled={busy} className="rounded-full" onClick={() => {
              remember(key, 'check');
              window.overdotDesktop?.keys();
            }}><KeyRound />{t('Desktop.credentials')}</Button>}
            <Button onClick={verify} disabled={busy} className="rounded-full">
              {busy ? <LoaderCircle className="animate-spin motion-reduce:animate-none" /> : <Check />}
              {t(busy ? 'Welcome.checking' : 'Welcome.check')}
            </Button>
          </>}
          {step === 'ready' && <Button disabled={busy} onClick={activate} className="rounded-full">
            {t('Welcome.activate')}<ArrowRight /></Button>}
          {failed && <div role="alert" className="grid gap-2 text-sm text-danger">
            {t(step === 'ready' ? 'Welcome.activationFailed' : 'Welcome.checkFailed')}
            <Link href="/workspace/admin?provider=openrouter" className={linkStyle}>{t('Admin.providers')}</Link>
          </div>}
          <div className="flex flex-wrap justify-center gap-1">
            {position > 0 && <Button variant="ghost" disabled={busy} onClick={() => next(steps[position - 1]!)}>
              <ArrowLeft />{t('SetupGuide.back')}</Button>}
            <Button data-welcome="skip" variant="ghost" disabled={busy && step === 'ready'} onClick={() => change(false)}>
              {t('Welcome.demo')}</Button>
            {simple&&!busy&&<ChangeView close={()=>change(false)}/>}
          </div>
        </div>
      </ActionDialog>
    </div>
  );
}
