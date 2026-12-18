'use client';

import { type Recipe, referenceServers } from '@overdot/core';
import { useTranslations } from 'next-intl';

export function RecipeSummary({ recipe, full = false }: { recipe: Recipe; full?: boolean }) {
  const t = useTranslations('Hub');
  const content =
    (recipe.kind === 'agent' || recipe.kind === 'pack')
      ? recipe.description || recipe.instructions
      : recipe.kind === 'skill'
        ? recipe.instructions
        : recipe.kind === 'reference'
          ? t(recipe.source === 'microsoft-learn' ? 'learnMcp' : recipe.source === 'cloudflare-docs' ? 'cloudflareMcp' : 'openaiMcp')
          : recipe.kind === 'local'
          ? t('starterLocal')
          : recipe.profile === 'open-meteo'
            ? t('starterRemote')
            : t('mcpTemplate');
  return (
    <div dir="auto" className="space-y-2 text-sm leading-6 text-muted-foreground [overflow-wrap:anywhere]">
      <p className={full ? 'whitespace-pre-wrap' : 'line-clamp-3'}>{content}</p>
      {full && (recipe.kind === 'agent' || recipe.kind === 'pack') && recipe.description && (
        <p className="whitespace-pre-wrap">{recipe.instructions}</p>
      )}
      {recipe.kind === 'pack' && (
        <ul className="space-y-2">
          {recipe.skills.map(skill => (
            <li key={skill.name}>
              <strong className="font-medium text-foreground">{skill.name}</strong>
              {full && <p className="whitespace-pre-wrap">{skill.instructions}</p>}
            </li>
          ))}
        </ul>
      )}
      {full && recipe.kind === 'reference' && (
        <div className="space-y-2">
          <p className="font-mono text-xs">{referenceServers[recipe.source]}</p>
          <p>{t('referenceHint')}</p>
        </div>
      )}
      {full && recipe.kind === 'mcp' && (
        <p className="font-mono text-xs">
          {recipe.profile} · {recipe.latitude}, {recipe.longitude}
        </p>
      )}
    </div>
  );
}
