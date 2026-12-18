import { RemoteConnections } from '@/components/remote-connections';
import { mayManage } from '@overdot/core';
import { connectorProfiles, deploymentPolicy } from '@overdot/core/config';
import { connectorRepository, integrationRepository, platformRole } from '@overdot/db/workspace';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { IntegrationsPanel } from '@/components/integrations-panel';
import { SystemSettings } from '@/components/system-settings';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getDatabase, requireWorkspace } from '@/server/context';

export default async function IntegrationsPage({ searchParams }: { searchParams: Promise<{ agent?: string }> }) {
  const { ownerId, repository, scope, operator, user } = await requireWorkspace();
  const db = getDatabase(), manage = mayManage(scope);
  const [inventory, agents, t, readiness, { agent }, canReadiness] = await Promise.all([
    integrationRepository(db, ownerId).inventory(), manage ? repository.listAgents() : [], getTranslations(), getTranslations('Readiness'), searchParams,
    deploymentPolicy().commercial ? platformRole(db, user.id) : operator,
  ]);
  const profiles=connectorProfiles(ownerId);
  const remote=await connectorRepository(db,ownerId).list();
  const choices=agents.filter(a=>a.provider!=='deterministic').map(({id,name})=>({id,name}));
  return (
    <SystemSettings help="/docs/connections" active="connections" heading={t('Settings.connectionsSection')} eyebrow={t('Tools.headline')} intro={t('Hub.mcpIntro')}>
      {manage&&<RemoteConnections catalog={process.env.OVERDOT_MCP_CATALOG==='1'} oauth={!!process.env.OVERDOT_MCP_OAUTH_CLIENTS||process.env.OVERDOT_MCP_CATALOG==='1'} effects={process.env.OVERDOT_MCP_WRITES==='1'} credentials={!!process.env.OVERDOT_MCP_PUBLIC_KEY_FILE} profiles={profiles} connections={remote} agents={choices} initial={choices.find(a=>a.id===agent)?.id}/>}
      <details className="mt-5 min-w-0 border-t pt-4" open={!remote.length||!!agent}>
      <summary className="mb-4 cursor-pointer font-semibold">{t('Hub.local')}<span className="mt-1 block text-sm font-normal text-muted-foreground">{t('Hub.localInfo')}</span></summary>
      {canReadiness && <Button asChild variant="outline" size="sm" className="mb-5"><Link href="/workspace/readiness">{readiness('heading')}</Link></Button>}
      {manage ? <IntegrationsPanel inventory={inventory} agents={agents.map(({ id, name }) => ({ id, name }))} initialAgent={agents.find(({ id }) => id === agent)?.id} /> : <section aria-label={t('Tools.connections')} className="space-y-3">
        <p className="text-sm text-muted-foreground">{t('Tools.readOnly')}</p>
        <ul className="space-y-2">{inventory.connections.map(({ id, name, discoverState }) => <li key={id} id={`integration-${id}`} className="flex scroll-mt-24 flex-wrap items-center gap-2"><span dir="auto">{name}</span><Badge variant="outline">{t(`Tools.discovery.${discoverState}`)}</Badge></li>)}</ul>
      </section>}
      </details>
    </SystemSettings>
  );
}
