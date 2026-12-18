import { idSchema, mayManage, permitsModel } from '@overdot/core';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { AgentLibrary } from '@/components/agent-library';
import { Button } from '@/components/ui/button';
import { requireWorkspace } from '@/server/context';

export default async function AgentsPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const { repository, models, scope } = await requireWorkspace();
  const { edit } = await searchParams;
  if (edit !== undefined) {
    const id = idSchema.safeParse(edit);
    if (!id.success) notFound();
    redirect(`/workspace/agents/${id.data}`);
  }
  const [agents, t] = await Promise.all([repository.listAgents(), getTranslations('Agents')]);
  const manage = mayManage(scope);
  return (
    <div className="mx-auto grid max-w-[1080px] min-w-0 gap-5 px-4 pt-6 pb-8 sm:px-8 sm:pt-7">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-baseline gap-2">
          <h1 className="text-base font-semibold">{t('available')}</h1>
          <span className="text-xs tabular-nums text-muted-foreground">{t('libraryCount', { count: agents.length })}</span>
        </div>
        {manage && <Button asChild size="sm"><Link href="/workspace/agents/new"><Plus aria-hidden="true" />{t('create')}</Link></Button>}
      </header>
      <AgentLibrary manage={manage} agents={agents.map(({ id, name, description, provider, model, reasoningEffort, appearance }) => ({
        id, name, description, provider, model, reasoningEffort, appearance, available: permitsModel({ provider, model, reasoningEffort }, models),
      }))} />
    </div>
  );
}
