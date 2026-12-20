'use client';

import { Download, Smartphone } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { QRCodeSVG } from 'qrcode.react';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { ActionDialog } from './ui/action-dialog';
import { Button } from './ui/button';
import { BrandMark } from './brand-mark';

type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

type Device = {
  instruction: 'ios' | 'android' | 'computer' | 'insecure';
  origin: string;
  share: boolean;
};

const Installation = createContext<{
  device: Device;
  install?: () => Promise<void>;
} | null>(null);

function deviceDetails(): Device {
  const { hostname, protocol, origin } = location;
  const local = /^(?:127\.|0\.0\.0\.0$|\[::1\]$|(?:.*\.)?localhost\.?$)/iu.test(hostname);
  const secure = window.isSecureContext && (protocol === 'https:' || local);
  const ios = /iPad|iPhone|iPod/u.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const instruction = !secure ? 'insecure' : ios ? 'ios' : /Android/u.test(navigator.userAgent) ? 'android' : 'computer';
  return { instruction, origin, share: secure && !local };
}

export function PwaConnection({ children }: { children: ReactNode }) {
  const t = useTranslations('Pwa');
  const [offline, setOffline] = useState(false);
  const [device, setDevice] = useState<Device>();
  const [prompt, setPrompt] = useState<InstallPrompt>();

  useEffect(() => {
    const mode = window.matchMedia('(display-mode: standalone), (display-mode: minimal-ui), (display-mode: window-controls-overlay)');
    const display = () => setDevice(mode.matches || (navigator as Navigator & { standalone?: boolean }).standalone ? undefined : deviceDetails());
    const refresh = () => setOffline(!navigator.onLine);
    function capture(event: Event) {
      event.preventDefault();
      setPrompt(event as InstallPrompt);
    }
    function installed() {
      setPrompt(undefined);
      setDevice(undefined);
    }
    display();
    refresh();
    window.addEventListener('beforeinstallprompt', capture);
    window.addEventListener('appinstalled', installed);
    mode.addEventListener('change', display);
    window.addEventListener('online', refresh);
    window.addEventListener('offline', refresh);
    if (window.isSecureContext && 'serviceWorker' in navigator)
      void navigator.serviceWorker.register('/overdot-sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => undefined);
    return () => {
      window.removeEventListener('beforeinstallprompt', capture);
      window.removeEventListener('appinstalled', installed);
      mode.removeEventListener('change', display);
      window.removeEventListener('online', refresh);
      window.removeEventListener('offline', refresh);
    };
  }, []);

  async function install() {
    if (!prompt) return;
    setPrompt(undefined);
    try {
      await prompt.prompt();
      if ((await prompt.userChoice).outcome === 'accepted') setDevice(undefined);
    } catch {}
  }

  return <Installation.Provider value={device ? { device, ...(prompt && { install }) } : null}>
    {children}
    {offline && <div role="status" className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card px-4 py-2 text-center text-sm text-foreground">{t('reconnect')}</div>}
  </Installation.Provider>;
}

export function InstallOverdot() {
  const context = useContext(Installation);
  const t = useTranslations('Pwa');
  if (!context) return null;
  const { device, install } = context;
  return <ActionDialog label={t('install')} trigger={<><Download aria-hidden />{t('install')}</>}>
    <div className="grid min-w-0 gap-4 text-sm leading-6 [overflow-wrap:anywhere]">
      <div className="flex items-center gap-3">
        <BrandMark className="size-11 shrink-0" />
        <div className="min-w-0">
          <p dir="ltr" className="font-semibold">{device.origin}</p>
          <p className="text-muted-foreground">{t('account')}</p>
        </div>
      </div>
      {install ? <Button type="button" className="h-auto min-h-10 whitespace-normal py-2" onClick={install}>
        <Download aria-hidden />{t('confirm')}
      </Button> : <p>{t(device.instruction)}</p>}
      {device.share && <div className="flex flex-col items-center gap-4 rounded-xl bg-sidebar p-4 sm:flex-row">
        <QRCodeSVG value={device.origin} size={144} level="M" marginSize={4} role="img" aria-label={t('qr')} className="shrink-0 rounded-lg" />
        <div>
          <h3 className="flex items-center gap-2 font-semibold"><Smartphone className="size-4 shrink-0" aria-hidden />{t('mobile')}</h3>
          <p className="mt-1 text-muted-foreground">{t('scan')}</p>
        </div>
      </div>}
      <p className="text-muted-foreground">{t('online')}</p>
    </div>
  </ActionDialog>;
}
