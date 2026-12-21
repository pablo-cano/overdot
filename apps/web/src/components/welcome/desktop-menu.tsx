'use client';

import { useTranslations } from 'next-intl';
import { PanelsTopLeft } from 'lucide-react';
import { Button } from '../ui/button';

declare global {
  interface Window {
    overdotDesktop?: { localBackup?():Promise<boolean>; backup?():void; verify?():void; keys(): void; menu(): void; updateChecks(enabled?: boolean): Promise<boolean> };
  }
}

export function DesktopMenu() {
  const t = useTranslations('Desktop');
  return <Button className="w-fit rounded-full" variant="outline" type="button" onClick={() => window.overdotDesktop?.menu()}>
    <PanelsTopLeft />{t('tools')}
  </Button>;
}
