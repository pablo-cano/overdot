'use client';

import type { OrganizationSummary } from '@overdot/core';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { z } from 'zod';
import { post } from '@/lib/http-client';
import { Logo, profileLogo } from './organization-logo';
import { Label } from './ui/fields';
import { SearchChoice } from './ui/choice';

export function WorkspaceSwitcher({
  organizations,
  active,
}: {
  organizations: OrganizationSummary[];
  active: string | null;
}) {
  const t = useTranslations('Organizations');
  const selected = organizations.find((org) => org.id === active);
  const router = useRouter();
  const id = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  async function change(value: string) {
    if (!value || value === active || pending) return;
    setPending(true);
    setError(false);
    const result = await post(
      '/api/workspace-selection',
      { organizationId: value === 'personal' ? null : value },
      z.object({ saved: z.literal(true) }),
    );
    if ('error' in result) {
      setError(true);
      setPending(false);
      return;
    }
    router.replace('/workspace');
    router.refresh();
  }
  return (
    <div className="mt-3 grid min-w-0 gap-1.5">
      <Label htmlFor={id}>{t('switch')}</Label>
      <div className="flex min-w-0 items-center gap-1.5">
        {selected && <Logo logo={profileLogo(selected)} className="size-8" />}
        <div className="min-w-0 flex-1">
          <SearchChoice
            id={id}
            disabled={pending}
            value={active ?? 'personal'}
            onChange={(value) => void change(value)}
            items={[
              { value: 'personal', label: t('personal') },
              ...organizations.map(({ id, name }) => ({ value: id, label: name })),
            ]}
          />
        </div>
      </div>
      {error && (
        <p role="alert" className="text-xs text-danger">
          {t('unavailable')}
        </p>
      )}
    </div>
  );
}
