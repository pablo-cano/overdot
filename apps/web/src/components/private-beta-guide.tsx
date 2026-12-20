import { isPublicSite } from '@/server/site';
import { deploymentPolicy } from '@overdot/core/config';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { GuideScreenshot } from './guide-screenshot';
import { guides, scenarios } from './guide-topics';

export async function PrivateBetaGuide() {
  const t = await getTranslations('PrivateBeta');
  const { localCoding } = deploymentPolicy();
  return (
    <>
      <Card className="gap-3 py-4">
        <CardHeader>
          <h2 className="text-lg font-semibold">{t('start')}</h2>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-6 text-muted-foreground">
          <p>{t('workspace')}</p>
          <p>{t('boundary')}</p>
          {!isPublicSite() && <Button asChild size="sm" variant="outline">
            <Link href="/workspace/projects">{t('openProjects')}</Link>
          </Button>}
        </CardContent>
      </Card>
      <ol className="grid list-decimal gap-4 ps-5 marker:text-sm marker:font-semibold marker:text-brand-accent">
        {scenarios.map((scenario, index) => (
          <li key={scenario.key} className="min-w-0 ps-1">
            <Card className="gap-3 py-4">
              <CardHeader>
                <h2 className="text-lg font-semibold">{t(`scenario.${scenario.key}.title`)}</h2>
              </CardHeader>
              <CardContent className="space-y-3 text-sm leading-6">
                <p>{t(`scenario.${scenario.key}.steps`)}</p>
                <GuideScreenshot name={guides.beta.shots[index]!} compact />
                <p className="text-muted-foreground">
                  <strong>{t('expect')} </strong>
                  {t(`scenario.${scenario.key}.evidence`)}
                </p>
                <div className="flex flex-wrap gap-2 [&>a]:h-auto [&>a]:min-h-8 [&>a]:max-w-full [&>a]:whitespace-normal [&>a]:py-2">
                  {!isPublicSite() && (scenario.key !== 'pi' || localCoding) && (
                    <Button asChild size="sm" variant="outline">
                      <Link href={scenario.path}>{t('open')}</Link>
                    </Button>
                  )}
                  {'input' in scenario && (
                    <Button asChild size="sm" variant="ghost">
                      <a href={`/beta/${scenario.input}`} download>
                        {t(`scenario.${scenario.key}.download`)}
                      </a>
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          </li>
        ))}
      </ol>
    </>
  );
}
