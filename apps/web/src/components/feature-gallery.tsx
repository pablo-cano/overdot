import { ArrowRight, ArrowUpRight } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import sizes from './guide-sizes.json';
import { Button } from './ui/button';

const product = [
  ['tasks', 'sequence'],
  ['research', 'bulk'],
  ['memory', 'index'],
  ['trials', 'trials'],
  ['events', 'events'],
  ['pages', 'pages'],
  ['browser', 'operation'],
  ['api', 'api'],
] as const;
const community = [
  ['providers', 'providers'],
  ['approvals', 'decision'],
  ['computer', 'computer'],
  ['vault', 'vault'],
  ['connections', 'mcp'],
  ['consolidation', 'consolidation'],
] as const;

export async function FeatureGallery({ local }: { local: boolean }) {
  const [locale, t, docs, tour] = await Promise.all([
    getLocale(),
    getTranslations('Install'),
    getTranslations('ProductDocs.topic'),
    getTranslations('Tour'),
  ]);
  return (
    <section id="features" className="mt-20 scroll-mt-12 sm:mt-28" aria-labelledby="gallery-title">
      <div className="mb-9 flex flex-wrap items-center justify-between gap-5">
        <h2 id="gallery-title" className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
          {t(local ? 'control' : 'features')}
        </h2>
        {local && (
          <Button asChild variant="outline" className="rounded-full">
            <Link href="/install">
              {tour('install')}
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        )}
      </div>
      <div className="grid gap-x-7 gap-y-12 md:grid-cols-2">
        {(local ? community : product).map(([topic, shot]) => {
          const [width, height] = sizes[shot][locale as keyof (typeof sizes)[typeof shot]];
          const title = shot === 'sequence' ? t('flow') : shot === 'bulk' ? t('bulk') : docs(`${topic}.title`);
          const detail =
            shot === 'sequence' ? t('flowIntro') : shot === 'bulk' ? t('bulkIntro') : docs(`${topic}.summary`);
          return (
            <Link key={topic} href={`/docs/${topic}`} className="group min-w-0">
              <div className="flex aspect-[16/10] items-center justify-center overflow-hidden rounded-3xl bg-muted p-5 sm:p-8">
                <Image
                  src={`/guide/${locale}/${shot}.jpg`}
                  width={width}
                  height={height}
                  unoptimized
                  alt=""
                  className="h-auto max-h-full w-auto max-w-full rounded-lg border shadow-md motion-safe:transition-transform motion-safe:group-hover:scale-[1.02]"
                />
              </div>
              <h3 className="mt-5 flex items-start justify-between gap-4 text-xl font-semibold tracking-tight group-hover:underline">
                {title}
                <ArrowUpRight aria-hidden="true" className="size-5 shrink-0" />
              </h3>
              <p className="mt-2 leading-6 text-pretty text-muted-foreground">{detail}</p>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
