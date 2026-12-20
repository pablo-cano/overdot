import { artifactStorageEnabled, webSearchEnabled } from '@overdot/core/config';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { CommunitySetup } from '@/components/community-setup';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { requireWorkspace } from '@/server/context';
import { version } from '@/server/community-release';
import { setupAvailable } from '@/server/setup';

export default async function SetupPage() {
  const { operator, models } = await requireWorkspace();
  if (!operator && !await setupAvailable()) notFound();
  const t = await getTranslations('Setup');
  return <div className="mx-auto grid max-w-3xl gap-5 p-5 sm:p-8">
    <header><Badge variant="outline" className="mb-3">Overdot Community · v{version}</Badge><h1 className="text-3xl font-semibold sm:text-4xl">{t('heading')}</h1><p className="mt-2 text-muted-foreground">{t('intro')}</p></header>
    {!operator ? <CommunitySetup /> : <>
      <section className="grid gap-3 rounded-xl border border-border bg-card p-5" aria-labelledby="setup-status">
        <h2 id="setup-status" className="text-lg font-semibold">{t('status')}</h2>
        <ul className="grid gap-2 text-sm">
          <li><Badge variant="outline">{t('operatorReady')}</Badge></li>
          <li>{t(models.length ? 'modelsReady' : 'modelsMissing', { count: models.length })}</li>
          <li>{t(artifactStorageEnabled() ? 'filesConfigured' : 'filesDisabled')}</li>
          <li>{t(webSearchEnabled() ? 'searchConfigured' : 'searchDisabled')}</li>
        </ul>
      </section>
      <section className="grid gap-3" aria-labelledby="setup-next"><h2 id="setup-next" className="text-lg font-semibold">{t('next')}</h2>
        <p className="text-sm text-muted-foreground">{t('providersHint')}</p>
        <div className="flex flex-wrap gap-2">{([['preferences','/workspace/settings'],['providers','/workspace/admin'],['agent','/workspace/agents'],['conversation','/workspace']] as const).map(([label, href]) => <Button key={label} asChild variant="outline"><Link href={href}>{t(label)}</Link></Button>)}</div>
      </section>
    </>}
  </div>;
}
