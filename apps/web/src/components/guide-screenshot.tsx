import { getLocale, getTranslations } from 'next-intl/server';
import { GuideImage } from './guide-controls';
import { captionKey, type Screenshot } from './guide-topics';
import sizes from './guide-sizes.json';

export async function GuideScreenshot({ name, compact }: { name: Screenshot; compact?: boolean }) {
  const [locale, t] = await Promise.all([getLocale(), getTranslations('ProductDocs.screens')]);
  const [width, height] = sizes[name][locale];
  return (
    <GuideImage
      src={`/guide/${locale}/${name}.jpg`}
      width={width!}
      height={height!}
      label={t(captionKey(name))}
      compact={compact}
    />
  );
}
