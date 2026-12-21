'use client';

import { ArrowUpRight, CheckCircle2, Download, RefreshCw } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { z } from 'zod';
import { post } from '@/lib/http-client';
import { newer, packageName, releases, releaseSchema, type DesktopPackage, type Release } from '@/lib/community-release';
import { BrandMark } from './brand-mark';
import { Badge } from './ui/badge';
import { Textarea } from './ui/fields';
import { Button } from './ui/button';
import { Checkbox } from './ui/checkbox';

const day = 86_400_000;
const receipt = z.object({ time: z.number().int().positive(), release: releaseSchema });
type Receipt = z.infer<typeof receipt>;
type Updates = {
  available?: Release;
  checked?: number;
  status: 'idle' | 'checking' | 'failed';
  check: () => void;
  automatic?: boolean;
  toggle: (enabled: boolean) => void;
};

const UpdateContext = createContext<Updates | null>(null);
export const useAvailableUpdate = () => useContext(UpdateContext)?.available;

export function CommunityUpdates({ actor, version, previews, children }: {
  actor: string; version: string; previews: boolean; children: ReactNode;
}) {
  const key = 'overdot.updates.' + actor;
  const resultKey = key + '.' + version + (previews ? '.preview' : '.stable');
  const [last, setLast] = useState<Receipt>();
  const [automatic, setAutomatic] = useState<boolean>();
  const [status, setStatus] = useState<Updates['status']>('idle');
  const pending = useRef(false);

  const check = useCallback(async () => {
    if (pending.current) return;
    pending.current = true;
    setStatus('checking');
    try {
      const response = await post('/api/updates', {}, releaseSchema, false, AbortSignal.timeout(10000));
      if ('error' in response) {
        setStatus('failed');
        return;
      }
      const result = { time: Date.now(), release: response.data };
      setLast(result);
      setStatus('idle');
      try { localStorage.setItem(resultKey, JSON.stringify(result)); } catch {}
    } finally {
      pending.current = false;
    }
  }, [resultKey]);

  useEffect(() => {
    const desktop = window.overdotDesktop;
    if (desktop) void desktop.updateChecks().then(setAutomatic, () => setAutomatic(false));
    function restore() {
      try {
        if (!desktop) setAutomatic(localStorage.getItem(key) === '1');
        const saved = receipt.safeParse(JSON.parse(localStorage.getItem(resultKey) ?? 'null'));
        setLast(saved.success && saved.data.time <= Date.now() && Date.now() - saved.data.time < day ? saved.data : undefined);
      } catch {
        if (!desktop) setAutomatic(false);
      }
    }
    restore();
    function sync(event: StorageEvent) {
      if (!event.key || event.key === key || event.key === resultKey) restore();
    }
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [key, resultKey]);

  useEffect(() => {
    if (!automatic || status === 'checking') return;
    const due = status === 'failed' ? Date.now() + day : (last?.time ?? 0) + day;
    function whenVisible() {
      if (!document.hidden && Date.now() >= due) void check();
    }
    const timer = window.setTimeout(whenVisible, Math.max(0, due - Date.now()));
    document.addEventListener('visibilitychange', whenVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', whenVisible);
    };
  }, [automatic, check, last, status]);

  function toggle(enabled: boolean) {
    if (window.overdotDesktop) {
      void window.overdotDesktop.updateChecks(enabled).then(setAutomatic, () => setAutomatic(false));
      return;
    }
    setAutomatic(enabled);
    try { localStorage.setItem(key, enabled ? '1' : '0'); } catch {}
  }

  const available = last && newer(last.release.version, version) ? last.release : undefined;
  return <UpdateContext.Provider value={{ available, checked: last?.time, status, check, automatic, toggle }}>
    {children}
  </UpdateContext.Provider>;
}

const formats = { windows: 'Windows · .exe', mac: 'macOS · .zip', ubuntu: 'Ubuntu · .deb', linux: 'Linux · .tar.gz' };

export function AboutOverdot({ version, previews, platform, outstanding }: {
  outstanding:number;
  version: string; previews: boolean; platform: DesktopPackage | 'server' | 'store';
}) {
  const u=useTranslations('Upgrade');
  const f=useTranslations('Feedback');
  const desk=useTranslations('Desktop');
  const [comment,write]=useState('');
  const [copied,result]=useState<'copied'|'failed'>();
  const draft=['Overdot '+version+' · '+(platform==='server'?u('platform'):platform==='store'?'Microsoft Store':formats[platform]),comment.trim()].join('\n');
  const [backup,setBackup]=useState(false);
  useEffect(()=>{
    let live=true;
    void window.overdotDesktop?.localBackup?.().then(ok=>{if(live)setBackup(ok);}).catch(()=>{});
    return ()=>{live=false;};
  },[]);
  const t = useTranslations('Updates');
  const format = useFormatter();
  const updates = useContext(UpdateContext);
  const release = updates?.available;
  const checking = updates?.status === 'checking';
  const failed = updates?.status === 'failed';
  const download = release?.downloads.find(item => item === platform);
  const url = release ? releases + '/tag/v' + release.version : releases;
  return <div className="grid min-w-0 max-w-2xl gap-5 text-sm leading-6">
    <div className="flex items-center gap-3 rounded-xl bg-sidebar p-4">
      <BrandMark className="size-12 shrink-0" />
      <div>
        <h3 className="font-semibold">Overdot Community</h3>
        <p className="text-muted-foreground">{t('running', { version })}</p>
      </div>
    </div>
    <section data-upgrade="" className="grid gap-3 rounded-xl border p-4">
      <h3 className="font-semibold">{u('title')}</h3>
      <p>{platform==='server'?u('platform'):platform==='store'?'Microsoft Store':formats[platform]} · {version}</p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className={outstanding?'font-medium':''}>{u('status',{count:outstanding})}</p>
        <Button type="button" variant="outline" size="sm" onClick={()=>location.reload()}>{u('refresh')}</Button>
      </div>
      <p>{u('pause')}</p>
      <p className="text-muted-foreground">{u(backup?'local':'host')}</p>
      <div className="flex flex-wrap items-center gap-3">
        {backup&&<Button type="button" variant="outline" className="h-auto min-h-9 whitespace-normal" onClick={()=>window.overdotDesktop?.backup?.()}>{u('backup')}</Button>}
        {backup&&<Button data-verify="" type="button" variant="outline" className="h-auto min-h-9 whitespace-normal" onClick={()=>window.overdotDesktop?.verify?.()}>{desk('verify')}</Button>}
        <a className="font-medium underline" href="/docs/installation">{u('restore')}</a>
      </div>
    </section>
    <details className="min-w-0 rounded-xl border p-4" data-feedback-note="">
      <summary className="cursor-pointer font-semibold">{f('title')}</summary>
      <div className="mt-3 grid min-w-0 gap-3">
        <p>{f('help')}</p>
        <label>{f('prompt')}<Textarea maxLength={1200} rows={3} value={comment} onChange={e=>{write(e.target.value);result(undefined);}}/></label>
        <p className="whitespace-pre-wrap rounded-lg bg-muted p-3 [overflow-wrap:anywhere]">{draft}</p>
        <Button type="button" className="h-auto min-h-10 py-2 justify-self-start whitespace-normal" variant="outline" disabled={!comment.trim()} onClick={async()=>{
          try{await navigator.clipboard.writeText(draft);result('copied');}catch{result('failed');}
        }}>{f('copy')}</Button>
        <p role="status">{copied&&f(copied)}</p>
      </div>
    </details>
    {updates && <div className="grid min-w-0 gap-3">
      <div role="status" className="grid gap-1 empty:hidden">
        {checking ? <p>{t('checking')}</p> : failed ? <p>{t('failed')}</p> : release ?
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold">{t('available', { version: release.version })}</h3>
            {release.preview && <Badge variant="outline">{t('preview')}</Badge>}
          </div> : updates.checked ? <p className="flex items-center gap-2"><CheckCircle2 className="size-4" aria-hidden />{t('current')}</p> : null}
        {updates.checked && <p className="text-xs text-muted-foreground">{t('checked', {
          time: format.dateTime(updates.checked, { dateStyle: 'medium', timeStyle: 'short' }),
        })}</p>}
      </div>
      {release && !checking && !failed && <div className="grid gap-2">
        <p>{t('prepare')}</p>
        <p>{t(platform)}</p>
      </div>}
      <div className="flex flex-wrap gap-2">
        {release && download && !checking && !failed &&
          <Button asChild className="h-auto min-h-10 whitespace-normal py-2">
            <a data-support target="_blank" rel="noopener noreferrer" href={releases + '/download/v' + release.version + '/' + packageName(release.version, download)}>
              <Download aria-hidden />{t('download', { platform: formats[download] })}
            </a>
          </Button>}
        <Button type="button" className="h-auto min-h-10 whitespace-normal py-2" variant={release ? 'outline' : 'default'} disabled={checking} onClick={updates.check}>
          <RefreshCw aria-hidden className={checking ? 'motion-safe:animate-spin' : ''} />{t('check')}
        </Button>
      </div>
    </div>}
    {!updates && <p>{t(platform === 'store' ? 'store' : 'managed')}</p>}
    <a data-support className="inline-flex w-fit items-center gap-1 font-medium underline underline-offset-4" target="_blank" rel="noopener noreferrer" href={url}>
      {t(release ? 'notes' : 'releases')}<ArrowUpRight aria-hidden className="size-4 shrink-0" />
    </a>
    {updates && <div className="grid gap-2 border-t pt-4">
      <label className="flex items-start gap-2.5 font-medium">
        <Checkbox className="mt-1" disabled={updates.automatic === undefined} checked={updates.automatic ?? false} onCheckedChange={enabled => updates.toggle(enabled === true)} />
        {t('automatic')}
      </label>
      <p className="text-muted-foreground">{t('privacy')} {previews && t('includesPreviews')}</p>
    </div>}
  </div>;
}
