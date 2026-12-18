import { mayManage, newAgentDefault } from '@overdot/core';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { AgentForm } from '@/components/agent-form';
import { requireWorkspace } from '@/server/context';

export default async function NewAgentPage() {
  const { repository, models, scope } = await requireWorkspace();
  if (!mayManage(scope)) notFound();
  const [preference, t] = await Promise.all([repository.modelPreference(), getTranslations('Agents')]);
  return <div className="mx-auto grid max-w-[980px] min-w-0 gap-5 px-4 pt-5 pb-6 sm:gap-6 sm:px-8 sm:pt-7">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <h1 className="text-[clamp(1.625rem,3vw,2.125rem)] leading-tight font-semibold tracking-[-0.045em]">{t('create')}</h1>
      <Link href="/workspace/agents" className="flex min-h-9 w-fit items-center gap-2 rounded-lg px-2.5 text-sm font-medium hover:bg-accent"><ArrowLeft aria-hidden="true" className="size-4" />{t('back')}</Link>
    </header>
    <AgentForm models={models} defaultChoice={newAgentDefault(preference, models)} />
  </div>;
}
