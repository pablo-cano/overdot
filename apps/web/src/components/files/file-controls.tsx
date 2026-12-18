'use client';

import { artifactLimits, isStillImage, mediaLimits, documentFormats, documentFormatSchema, type ArtifactMetadata, type DocumentFormat } from '@overdot/core';
import { useId } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { SearchChoice } from '@/components/ui/choice';
import { Label } from '@/components/ui/fields';

export function DocumentChoice({ value, change, disabled, demo }: { value?: DocumentFormat; change: (format?: DocumentFormat) => void; disabled?: boolean; demo?: boolean }) {
  const t = useTranslations('Files');
  const id = useId();
  const hint = demo && value ? `${id}-demo` : undefined;
  return <div className="grid min-w-0 max-w-xs gap-1.5">
    <Label htmlFor={id}>{t('requestDocument')}</Label>
    <SearchChoice id={id} describedBy={hint} disabled={disabled} value={value ?? 'none'} onChange={(option) => change(documentFormatSchema.safeParse(option).data)} items={[
      { value: 'none', label: t('noDocument') }, ...documentFormats.map((format) => ({ value: format, label: t(`format.${format}`) })),
    ]} />
    {hint && <p id={hint} className="text-xs text-muted-foreground">{t('demoDocument')}</p>}
  </div>;
}

export function AttachmentPicker({ files, selected, change, disabled, task = false, images = false }: { files: ArtifactMetadata[]; selected: string[]; change: (ids: string[]) => void; disabled?: boolean; task?: boolean; images?:boolean }) {
  const t = useTranslations('Files');
  const id = useId();
  const visualCount=files.filter(({format,id})=>isStillImage(format)&&selected.includes(id)).length;
  const eligible = files.filter(({id,origin})=>origin==='upload'&&!selected.includes(id)).map(({id,filename,format,previewable})=>{
    const reason=isStillImage(format)?!images?'imageUnsupportedChoice':visualCount>=mediaLimits.visualCount?'tooManyImages':undefined:previewable?undefined:'extractFirst';
    return {value:id,label:reason?`${filename} · ${t(reason)}`:filename,disabled:!!reason};
  });
  return <div className="grid min-w-0 gap-2">
    <Label htmlFor={id}>{t(images?'attachInputs':'attach')}</Label>
    <SearchChoice id={id} value="" disabled={disabled || selected.length >= artifactLimits.references || !eligible.length} onChange={(value) => {
      if (eligible.some((file) => file.value === value&&!file.disabled)) change([...selected, value].slice(0, artifactLimits.references));
    }} items={eligible} />
    {selected.map((id) => <Button key={id} disabled={disabled} type="button" size="sm" variant="outline" className="w-fit max-w-full whitespace-normal [overflow-wrap:anywhere]" onClick={() => change(selected.filter((value) => value !== id))}>
      {t('detach', { file: files.find((file) => file.id === id)?.filename ?? t('unknown') })}
    </Button>)}
    <p className="text-xs text-muted-foreground">{t(task ? 'taskAttachHint' : 'attachHint')} {t(images?'imageConsent':'imageUnsupported')}</p>
  </div>;
}
