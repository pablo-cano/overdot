'use client';

import { type DocumentPages, filenameSchema, pdfPageSchema, artifactLimits } from '@overdot/core';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { z } from 'zod';
import { Button } from '../ui/button';

const evidence = z.object({
  filename: filenameSchema,
  excerpts: z.array(z.object({
    page: pdfPageSchema, start: z.int(), end: z.int(), text: z.string().max(artifactLimits.promptExcerpt),
  })).max(8),
});

export function Evidence({ source, subject, attempt }: { source: DocumentPages; subject: string; attempt?: number }) {
  const t = useTranslations();
  const [data, setData] = useState<z.infer<typeof evidence>>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!source.fragments?.length) return null;
  async function toggle() {
    if (data) return setData(undefined);
    setBusy(true);
    setFailed(false);
    try {
      const query = new URLSearchParams({ evidence: subject });
      if (attempt) query.set('attempt', String(attempt));
      const response = await fetch('/api/files/' + source.id + '?' + query, { cache: 'no-store' });
      if (!response.ok) throw new Error();
      setData(evidence.parse(await response.json()));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return <div className="my-2 text-sm [overflow-wrap:anywhere]">
    <Button className="h-auto min-h-10 max-w-full py-2 whitespace-normal" type="button" variant="outline" disabled={busy} aria-expanded={!!data} onClick={toggle}>
      {t('Dot.fragments')} · {source.sha256?.slice(0,8)}
    </Button>
    {failed && <p role="status">{t('Dot.evidenceUnavailable')}</p>}
    {data && <div className="mt-2 rounded-xl bg-muted p-3">
      <p>{data.filename} · SHA-256 {source.sha256}</p>
      {data.excerpts.map(({ page, start, end, text }) => <blockquote key={page + '-' + start} className="mt-2">
        <strong>[p. {page}] {start + 1}–{end} {source.ocrPages.includes(page) && 'OCR'}</strong>
        <p className="whitespace-pre-wrap" dir="auto">{text}</p>
      </blockquote>)}
    </div>}
  </div>;
}
