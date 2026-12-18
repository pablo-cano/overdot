import type { ReportFormat, ResearchSource } from '@overdot/core';

export const reportMedia: Record<ReportFormat, { extension: string; mime: string }> = {
  markdown: { extension: 'md', mime: 'text/markdown' }, text: { extension: 'txt', mime: 'text/plain' },
  json: { extension: 'json', mime: 'application/json' }, csv: { extension: 'csv', mime: 'text/csv' },
};

type Report = { taskId: string; attempt: number; title: string; reply: string; sources: ResearchSource[] };
const readable = (source: ResearchSource) => [
  `[${source.citation}] ${source.url}`,
  ...(source.content ? [source.content.title || '', source.content.excerpt, `${source.content.fetchedAt} · SHA-256 ${source.content.sha256}`] : [source.state]),
].filter(Boolean).join('\n');

export function csvCell(value: string) {
  const start = value.normalize('NFKC').replace(/^[\s\p{C}]+/u, '');
  const treated = /^[=+\-@]/u.test(start) || /^[\t\r\n]/u.test(value) ? `'${value}` : value;
  return `"${treated.replaceAll('"', '""')}"`;
}

export function renderReport(format: ReportFormat, report: Report) {
  if (format === 'json') return JSON.stringify({ version: 1, ...report }, null, 2) + '\n';
  if (format === 'csv') return [
    ['task_id', 'attempt', 'reference', 'status', 'url', 'title', 'text', 'retrieved_at', 'sha256'],
    [report.taskId, String(report.attempt), '', 'completed', '', report.title, report.reply, '', ''],
    ...report.sources.map(({ citation, url, state, content }) => [report.taskId, String(report.attempt), citation, state, url, content?.title ?? '', content?.excerpt ?? '', content?.fetchedAt ?? '', content?.sha256 ?? '']),
  ].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
  const header = `${report.taskId} · ${report.attempt}`;
  const payload = [report.reply, ...report.sources.map(readable)].join('\n\n');
  if (format === 'text') return `${report.title}\n${header}\n\n${payload}\n`;
  const heading = report.title.replace(/[\r\n]/gu, ' ').replace(/[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/gu, '\\$&');
  const fence = '`'.repeat(Math.max(3, ...[...payload.matchAll(/`+/gu)].map(([run]) => run.length + 1)));
  return `# ${heading}\n\n${header}\n\n${fence}text\n${payload}\n${fence}\n`;
}