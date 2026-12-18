import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { noticeRepository } from '@overdot/db/workspace';
import { LocalTimestamp } from '@/components/local-timestamp';
import { NotificationControls } from '@/components/notification-controls';
import { getDatabase,requireWorkspace } from '@/server/context';
import { getPreferences } from '@/i18n/request';
import { noticeHref } from '@/lib/activity-links';

export default async function NotificationsPage(){
  const [{ownerId,user},t,{timeZone}]=await Promise.all([requireWorkspace(),getTranslations('Notices'),getPreferences()]);
  const repository=noticeRepository(getDatabase(),user.id);
  const [items,settings]=await Promise.all([repository.list(ownerId),repository.settings()]);
  return <div className="mx-auto grid max-w-5xl gap-5 p-5 sm:p-8">
    <header className="space-y-2"><h1 className="text-3xl font-semibold tracking-tight">{t('heading')}</h1><p className="text-sm text-muted-foreground">{t('scope')}</p></header>
    <div className="grid items-start gap-5 md:grid-cols-[1.4fr_1fr]">
      <section aria-labelledby="notice-items" className="space-y-3 rounded-xl border border-border bg-card p-5 sm:p-6"><h2 id="notice-items" className="text-xl font-semibold">{t('recent')}</h2>
        {items.length?<ol className="grid divide-y divide-border">{items.map((notice)=><li className="flex flex-wrap justify-between gap-2 py-3 text-sm" key={notice.id}>
          <Link className="font-medium underline underline-offset-4" href={noticeHref(notice)}>{t(`kind.${notice.kind}`)}</Link><LocalTimestamp value={notice.createdAt} configuredTimeZone={timeZone}/>
        </li>)}</ol>:<p className="text-sm text-muted-foreground">{t('empty')}</p>}</section>
      <NotificationControls initial={settings} actor={user.id}/>
    </div>
  </div>;
}
