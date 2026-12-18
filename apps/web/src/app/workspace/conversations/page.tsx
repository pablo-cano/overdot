import { getTranslations } from 'next-intl/server';
import { ConversationFinder } from '@/components/conversation-finder';
import { requireWorkspace } from '@/server/context';

export default async function ConversationSearch(){
  const [{repository},t]=await Promise.all([requireWorkspace(),getTranslations('ConversationSearch')]);
  const threads=await repository.listConversations();
  return <section className="mx-auto grid max-w-3xl gap-5 p-5 sm:p-8">
    <header className="space-y-2"><h1 className="text-3xl font-semibold tracking-tight">{t('heading')}</h1><p className="text-sm text-muted-foreground">{t('hint')}</p></header>
    <ConversationFinder recent={threads.map(({id,title})=>({id,title}))}/>
  </section>;
}
