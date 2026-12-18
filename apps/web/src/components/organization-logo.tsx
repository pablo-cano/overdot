'use client';

import type { OrganizationLogo, OrganizationSummary } from '@overdot/core';
import {
  avatarColors,
  avatarExpressions,
  avatarShapes,
  defaultAgentAppearance,
  DEFAULT_AVATAR_SETTINGS,
} from '@overdot/core/appearance';
import { useTranslations } from 'next-intl';
import { useId } from 'react';
import { AgentAvatar } from './agent-avatar';
import { Button } from './ui/button';
import { Choice } from './ui/choice';
import { Input, Label } from './ui/fields';

export function profileLogo(org?: OrganizationSummary): OrganizationLogo {
  if (org?.logo) return org.logo;
  if (!org) return { shape: 'squircle', color: '#4c8cdb', expression: 'happy' };
  const { shape, settings } = defaultAgentAppearance(org.id);
  const color = avatarColors[parseInt(org.id.slice(0, 4), 16) % avatarColors.length]!.value;
  return { shape, color, expression: settings.expression };
}

export function Logo({ logo, className }: { logo: OrganizationLogo; className?: string }) {
  return (
    <AgentAvatar
      className={className}
      agentId="organization"
      appearance={{
        shape: logo.shape,
        color: logo.color,
        settings: { ...DEFAULT_AVATAR_SETTINGS, expression: logo.expression },
      }}
    />
  );
}

export function LogoEditor({ value, change }: { value: OrganizationLogo; change: (logo: OrganizationLogo) => void }) {
  const t = useTranslations('AgentAppearance');
  const labels = useTranslations('OrgProfile');
  const id = useId();
  return (
    <fieldset className="grid min-w-0 gap-4">
      <legend className="mb-2 text-sm font-medium">{labels('logo')}</legend>
      <div className="flex flex-wrap items-center gap-4 rounded-xl bg-muted p-3">
        <Logo logo={value} className="size-16" />
        <div className="grid min-w-0 flex-1 gap-1">
          <Label htmlFor={id}>{t('expression')}</Label>
          <Choice
            id={id}
            value={value.expression}
            items={avatarExpressions.map(({ value }) => ({ value, label: t(`expressions.${value}`) }))}
            onChange={(v) => change({ ...value, expression: v as OrganizationLogo['expression'] })}
          />
        </div>
      </div>
      <div className="grid grid-cols-4 gap-1 sm:grid-cols-8">
        {avatarShapes.map(({ value: shape }) => (
          <Button
            type="button"
            key={shape}
            variant="outline"
            aria-pressed={shape === value.shape}
            className="h-11 px-0 aria-pressed:border-primary aria-pressed:ring-1 aria-pressed:ring-primary"
            aria-label={t(`shapes.${shape}`)}
            onClick={() => change({ ...value, shape })}
          >
            <Logo logo={{ ...value, shape }} className="size-9" />
          </Button>
        ))}
      </div>
      <div role="group" aria-label={t('color')} className="flex flex-wrap gap-1.5">
        {avatarColors.map(({ value: color, key }) => (
          <Button
            key={color}
            type="button"
            variant="outline"
            size="icon"
            aria-label={t('namedColor', { color: t(`colors.${key}`) })}
            aria-pressed={value.color === color}
            onClick={() => change({ ...value, color })}
            className="size-8 rounded-full p-1 aria-pressed:ring-1 aria-pressed:ring-primary"
          >
            <span className="size-full rounded-full border" style={{ backgroundColor: color }} />
          </Button>
        ))}
        <Input
          type="color"
          aria-label={t('customColor')}
          value={value.color}
          onChange={(e) => change({ ...value, color: e.currentTarget.value })}
          className="h-8 w-11 p-1"
        />
      </div>
    </fieldset>
  );
}
