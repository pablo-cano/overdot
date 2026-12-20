'use client';

import { artifactMetadataSchema, documentFormats, documentFormatSchema, type DocumentFormat, reportFormat, reportFormats, reportMetadata, reportPreview, type ApiError, type ReportFormat, type ReportMetadata } from '@overdot/core';
import { Download, FileText } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { FileShelf, useScopedFiles } from '@/components/files/file-shelf';
import { Button } from '@/components/ui/button';
import { SearchChoice } from '@/components/ui/choice';
import { Label } from '@/components/ui/fields';
import { post } from '@/lib/http-client';

export function ReportPanel({ taskId, initial, documents = false, manage }: { taskId: string; initial: ReportMetadata[]; documents?: boolean; manage: boolean }) {
  const t = useTranslations();
  const formats = useMemo(() => [
    ...reportFormats.map(value => ({ value, label: t(`Reports.formats.${value}`) })),
    ...(documents ? documentFormats.map(value => ({ value, label: t(`Files.format.${value}`) })) : []),
  ], [documents, t]);
  const [reports, setReports] = useState(initial);
  const [format, setFormat] = useState<ReportFormat | DocumentFormat>('markdown');
  const scope = { taskId };
  const { files, setFiles } = useScopedFiles([], scope, documents);
  const [preview, setPreview] = useState<{ report: ReportMetadata; content: string }>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<ApiError | 'saved'>();
  async function create() {
    setBusy(true); setStatus(undefined);
    if (documentFormatSchema.safeParse(format).success) {
      const artifact = await post('/api/files/deliverable', { id: taskId, lane: 'task', format }, artifactMetadataSchema);
      setBusy(false);
      if ('error' in artifact) { setStatus(artifact.error); return; }
      setFiles((prior) => [...prior.filter(({ id }) => id !== artifact.data.id), artifact.data]);
      setStatus('saved');
      return;
    }
    const result = await post(`/api/tasks/${taskId}/reports`, { format }, reportMetadata);
    setBusy(false);
    if ('error' in result) { setStatus(result.error); return; }
    setReports((prior) => [...prior.filter(({ id }) => id !== result.data.id), result.data]);
    setStatus('saved');
  }
  async function show(report: ReportMetadata) {
    setBusy(true); setStatus(undefined);
    try {
      const response = await fetch(`/api/reports/${report.id}?preview=1`, { cache: 'no-store' });
      if (!response.ok) throw new Error('Artifact preview unavailable.');
      const data = reportPreview.parse(await response.json());
      if (data.report.id !== report.id || data.report.taskId !== taskId) throw new Error('Artifact scope mismatch.');
      setPreview(data);
    } catch { setStatus('unexpected'); }
    finally { setBusy(false); }
  }
  return <section aria-labelledby="report-heading" className="mt-5 grid min-w-0 gap-4 rounded-2xl border border-border bg-card p-5 sm:p-6">
    <div><h2 id="report-heading" className="text-xl font-semibold">{t('Reports.heading')}</h2><p className="mt-1 text-sm text-muted-foreground">{t('Reports.hint')}</p></div>
    {manage && <div className="flex flex-wrap items-end gap-3">
      <div className="grid min-w-44 gap-2"><Label htmlFor="report-format">{t('Reports.format')}</Label><SearchChoice id="report-format" value={format} onChange={(value) => { const parsed = reportFormat.safeParse(value).data ?? (documents ? documentFormatSchema.safeParse(value).data : undefined); if (parsed) setFormat(parsed); }} items={formats} /></div>
      <Button type="button" disabled={busy || [...reports, ...files].some((entry) => entry.format === format)} onClick={() => void create()}>{t('Reports.create')}</Button>
    </div>}
    {status && <p role={status === 'saved' ? 'status' : 'alert'} className="text-sm">{status === 'saved' ? t('Reports.saved') : t(`Errors.${status}`)}</p>}
    {!!reports.length && <ul className="grid gap-2">
      {reports.map((report) => <li id={'report-'+report.id} key={report.id} className="grid min-w-0 gap-2 rounded-lg border border-border p-3">
        <p className="text-sm font-semibold">{t(`Reports.formats.${report.format}`)} · {t('Reports.bytes', { count: report.bytes })}</p>
        <p className="font-mono text-xs text-muted-foreground [overflow-wrap:anywhere]" dir="ltr">SHA-256 {report.sha256}</p>
        <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={busy} type="button" onClick={() => void show(report)}><FileText aria-hidden="true" />{t('Reports.preview')}</Button>
          <Button size="sm" variant="outline" asChild><a href={`/api/reports/${report.id}`} aria-label={t('Reports.downloadFormat', { format: t(`Reports.formats.${report.format}`) })}><Download aria-hidden="true" />{t('Reports.download')}</a></Button></div>
      </li>)}
    </ul>}
    {documents && <FileShelf scope={scope} files={files} change={setFiles} manage={manage} />}
    {preview && <div className="grid min-w-0 gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 id="report-preview" className="text-sm font-semibold">{t('Reports.previewFormat', { format: t(`Reports.formats.${preview.report.format}`) })}</h3>
        <Button size="sm" variant="ghost" type="button" onClick={() => setPreview(undefined)}>{t('Common.close')}</Button></div>
      <pre aria-labelledby="report-preview" tabIndex={0} className="max-h-80 overflow-auto rounded-lg border border-border bg-sidebar p-3 text-xs whitespace-pre-wrap [overflow-wrap:anywhere]">{preview.content}</pre>
    </div>}
  </section>;
}
