'use client';

import { artifactMetadataSchema, type DocumentFormat } from '@overdot/core';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { DocumentChoice } from './file-controls';
import { FileShelf, useScopedFiles } from './file-shelf';
import { post } from '@/lib/http-client';
import { Button } from '@/components/ui/button';

export function TurnDeliverables({ turnId, completed, manage }: { turnId: string; completed: boolean; manage: boolean }) {
  const t = useTranslations('Files');
  const [format, setFormat] = useState<DocumentFormat | undefined>('pdf');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const scope = { turnId };
  const { files, setFiles, loading, unavailable } = useScopedFiles([], scope);
  async function create() {
    if (!format) return;
    setBusy(true); setError(false);
    const result = await post('/api/files/deliverable', { id: turnId, lane: 'turn', format }, artifactMetadataSchema);
    setBusy(false);
    if ('error' in result) setError(true);
    else setFiles((prior) => [result.data, ...prior.filter(({ id }) => id !== result.data.id)]);
  }
  return <div className="grid min-w-0 gap-3">
    {manage && completed && <div className="flex flex-wrap items-end gap-3"><DocumentChoice value={format} change={setFormat} disabled={busy || loading || unavailable} />
      <Button type="button" size="sm" disabled={!format || busy || loading || unavailable || files.some((file) => file.format === format)} onClick={() => void create()}>{t('create')}</Button></div>}
    {(error || unavailable) && <p role="alert" className="text-sm text-danger">{t('unavailable')}</p>}
    {loading && <p role="status" className="text-sm text-muted-foreground">{t('loading')}</p>}
    {files.length ? <FileShelf scope={scope} files={files} change={setFiles} manage={manage} /> : !loading && !unavailable && <p className="text-sm text-muted-foreground">{t('empty')}</p>}
  </div>;
}
