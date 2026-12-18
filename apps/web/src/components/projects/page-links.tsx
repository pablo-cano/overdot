import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Button } from '@/components/ui/button';

export async function PageLinks({ latest, older }: { latest?: string; older?: string }) {
  if (!latest && !older) return null;
  const t = await getTranslations('Common');
  return (
    <div className="mt-4 flex flex-wrap gap-2">
      {latest && <Button asChild size="sm" variant="outline"><Link href={latest}>{t('firstPage')}</Link></Button>}
      {older && <Button asChild size="sm" variant="outline"><Link href={older}>{t('nextPage')}</Link></Button>}
    </div>
  );
}
