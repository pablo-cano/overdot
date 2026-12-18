import { artifactLimits, documentRequestSchema, type DocumentCitation, type DocumentRequest, type Locale } from '@overdot/core';
import { Document, HeadingLevel, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } from 'docx';
import PDFDocument from 'pdfkit';
import PptxGenJS from 'pptxgenjs';
import { chartData } from './charts';
import { inspectArtifact } from './inspect';
import { writeWorkbook } from './workbook';

const labels = {
  en: { sources: 'Sources', sections: 'Findings' },
  it: { sources: 'Fonti', sections: 'Risultati' },
  fr: { sources: 'Sources', sections: 'Résultats' },
  de: { sources: 'Quellen', sections: 'Ergebnisse' },
  ko: { sources: '출처', sections: '결과' },
  es: { sources: 'Fuentes', sections: 'Hallazgos' },
} as const;
const green = '154637';
const dark = '202B27';
const pale = 'E5EFEA';
const valueText = (value: string | number | null) => value === null ? '' : String(value);
const clean = (value: string) => value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/gu, '');
const cellText = (value: string | number | null) => clean(valueText(value)).replace(/\s+/gu, ' ');

function pdf(plan: DocumentRequest, sources: DocumentCitation[], locale: Locale): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const output = new PDFDocument({ size: 'A4', margin: 52, bufferPages: true, info: { Title: plan.title, Author: 'Overdot', Subject: labels[locale].sections } });
    const hangul = locale === 'ko' || /\p{Script=Hangul}/u.test(JSON.stringify([plan, sources]));
    const normal = hangul ? 'Korean' : 'Helvetica';
    const bold = hangul ? 'Korean-Bold' : 'Helvetica-Bold';
    if (hangul) {
      output.registerFont(normal, '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc', 'NotoSansCJKkr-Regular');
      output.registerFont(bold, '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc', 'NotoSansCJKkr-Bold');
    }
    const parts: Buffer[] = [];
    let size = 0;
    output.on('data', (data: Buffer) => {
      size += data.length;
      if (size > artifactLimits.bytes) output.destroy(new Error('PDF exceeds document limit.'));
      else parts.push(data);
    });
    output.on('error', reject);
    output.on('end', () => resolve(Buffer.concat(parts)));
    const ensure = (height: number) => { if (output.y + height >= output.page.height - 65) output.addPage(); };
    const heading = (value: string) => { ensure(52); output.moveDown(0.5).fillColor(`#${green}`).font(bold).fontSize(15).text(value).moveDown(0.45); };
    const paragraph = (value: string) => output.font(normal).fillColor(`#${dark}`).fontSize(11).text(clean(value), { lineGap: 3 }).moveDown(0.55);
    output.fillColor(`#${green}`).font(bold).fontSize(28).text(plan.title, { lineGap: 4 }).moveDown();
    for (const section of plan.sections) {
      heading(section.heading);
      for (const value of section.paragraphs) paragraph(value);
      for (const value of section.bullets) paragraph(`• ${value}`);
    }
    for (const table of plan.tables) {
      heading(table.title);
      const left = 52;
      const width = (output.page.width - left * 2) / table.headers.length;
      const row = (cells: (string | number | null)[], header: boolean, shade = false) => {
        const font = header ? bold : normal;
        output.font(font).fontSize(9);
        const height = Math.max(22, ...cells.map((cell) => output.heightOfString(cellText(cell), { width: width - 12 }) + 13));
        const y = output.y;
        if (header || shade) output.rect(left, y, width * cells.length, height).fill(`#${header ? green : pale}`);
        for (const [index, cell] of cells.entries()) output.fillColor(header ? '#FFFFFF' : `#${dark}`).text(cellText(cell), left + index * width + 6, y + 6, { width: width - 12 });
        output.x = left;
        output.y = y + height;
      };
      ensure(50);
      row(table.headers, true);
      for (const [index, cells] of table.rows.entries()) {
        output.font(normal).fontSize(9);
        const estimated = Math.max(...cells.map((cell) => output.heightOfString(cellText(cell), { width: width - 12 }))) + 17;
        if (output.y + estimated >= output.page.height - 65) { output.addPage(); row(table.headers, true); }
        row(cells, false, index % 2 === 0);
      }
      output.moveDown();
    }
    if (sources.length) { heading(labels[locale].sources); for (const source of sources) paragraph(`[${source.citation}] ${source.title}\n${source.url}`); }
    const { start, count } = output.bufferedPageRange();
    for (let index = start; index < start + count; index++) {
      output.switchToPage(index);
      const bottom = output.page.margins.bottom;
      output.page.margins.bottom = 0;
      output.lineWidth(0.6).strokeColor(`#${pale}`).moveTo(52, output.page.height - 44).lineTo(output.page.width - 52, output.page.height - 44).stroke();
      output.font(normal).fontSize(9).fillColor(`#${green}`).text(`Overdot  ·  ${index - start + 1} / ${count}`, 52, output.page.height - 33, { width: output.page.width - 104, align: 'right', lineBreak: false });
      output.page.margins.bottom = bottom;
    }
    output.end();
  });
}

function word(plan: DocumentRequest, sources: DocumentCitation[], locale: Locale) {
  const blocks: (Paragraph | Table)[] = [new Paragraph({ text: plan.title, heading: HeadingLevel.TITLE })];
  const paragraph = (value: string) => new Paragraph({ text: clean(value), spacing: { after: 120, line: 280 } });
  const heading = (value: string) => new Paragraph({ text: value, heading: HeadingLevel.HEADING_1 });
  for (const section of plan.sections) {
    blocks.push(heading(section.heading), ...section.paragraphs.map(paragraph), ...section.bullets.map((item) => new Paragraph({ text: clean(item), bullet: { level: 0 } })));
  }
  for (const table of plan.tables) {
    blocks.push(heading(table.title));
    const cell = (value: string | number | null, header: boolean) => new TableCell({
      ...(header ? { shading: { fill: green } } : {}), margins: { top: 90, bottom: 90, left: 120, right: 120 },
      children: [new Paragraph({ children: [new TextRun({ text: clean(valueText(value)), bold: header, color: header ? 'FFFFFF' : dark })] })],
    });
    blocks.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [new TableRow({ children: table.headers.map((value) => cell(value, true)), tableHeader: true }), ...table.rows.map((row) => new TableRow({ children: row.map((value) => cell(value, false)) }))] }));
  }
  if (sources.length) blocks.push(heading(labels[locale].sources), ...sources.flatMap((source) => [paragraph(`[${source.citation}] ${source.title}`), paragraph(source.url)]));
  return Packer.toBuffer(new Document({ title: plan.title, creator: 'Overdot', description: labels[locale].sections,
    styles: { default: { document: { run: { font: 'Calibri', size: 22, color: dark } }, heading1: { run: { color: green, size: 31, bold: true } } } },
    sections: [{ children: blocks }],
  }));
}

async function slides(plan: DocumentRequest, sources: DocumentCitation[], locale: Locale) {
  const story = new PptxGenJS();
  story.layout = 'LAYOUT_WIDE';
  story.author = 'Overdot';
  story.title = plan.title;
  story.subject = labels[locale].sections;
  const slide = (title: string) => {
    const page = story.addSlide();
    page.background = { color: 'F7FAF8' };
    page.addText(title, { x: 0.62, y: 0.4, w: 12, h: 0.85, bold: true, color: green, fontSize: 28, fit: 'shrink' });
    page.addText('Overdot', { x: 0.62, y: 7.08, w: 12, h: 0.2, color: green, fontSize: 10 });
    page.slideNumber = { x: 11.6, y: 7.02, w: 0.7, h: 0.3, align: 'right', color: green, fontSize: 10 };
    return page;
  };
  const cover = slide('Overdot');
  cover.addText(plan.title, { x: 0.66, y: 2, w: 11.6, h: 2.4, color: green, bold: true, fontSize: 44, fit: 'shrink' });
  for (const section of plan.sections) {
    for (const value of section.paragraphs) slide(section.heading).addText(clean(value), { x: 0.68, y: 1.55, w: 11.9, h: 5.2, fontSize: 23, color: dark, valign: 'top', fit: 'shrink' });
    if (section.bullets.length) slide(section.heading).addText(section.bullets.map((item) => ({ text: clean(item), options: { bullet: true, breakLine: true } })),
      { x: 0.68, y: 1.55, w: 11.9, h: 5.2, fontSize: 21, color: dark, valign: 'top', fit: 'shrink' });
  }
  for (const table of plan.tables) {
    for (let current = 0; current < table.rows.length; current += 6) {
      const rows = table.rows.slice(current, current + 6);
      slide(table.title).addTable([
        table.headers.map((name) => ({ text: name, options: { color: 'FFFFFF', fill: { color: green }, bold: true } })), ...rows.map((row) => row.map((cell) => ({ text: clean(valueText(cell)) }))),
      ], { x: 0.67, y: 1.48, w: 11.85, h: 5.2, color: dark, fontSize: 12, autoPage: true, autoPageRepeatHeader: true, autoPageSlideStartY: 0.9, margin: 0.09, border: { color: 'D6E4DC', pt: 0.6 } });
    }
    const chart = chartData(table);
    if (chart) {
      const page = slide(chart.title);
      const low = Math.min(0, ...chart.values), high = Math.max(0, ...chart.values);
      const x = (n: number) => 3.9 + (n - low) * 6.5 / (high - low || 1);
      const origin = x(0);
      for (const [index, value] of chart.values.entries()) {
        const y = 1.53 + index * 0.62;
        page.addText(clean(chart.labels[index]!), { x: 0.68, y, w: 3.05, h: 0.43, fontSize: 13, fit: 'shrink', color: dark });
        page.addShape(story.ShapeType.rect, { x: Math.min(origin,x(value)), y: y + 0.04, w: Math.max(0.01, Math.abs(x(value) - origin)), h: 0.32, fill: { color: green }, line: { color: green, transparency: 100 } });
        page.addText(String(value), { x: 10.63, y, w: 1.95, h: 0.43, fontSize: 13, color: dark, fit: 'shrink' });
      }
      page.addShape(story.ShapeType.line, { x: origin, y: 1.45, w: 0, h: chart.values.length * 0.62, line: { color: '84978F', width: 0.5 } });
    }
  }
  if (sources.length) slide(labels[locale].sources).addText(sources.map((source) => `[${source.citation}] ${source.title}\n${source.url}`).join('\n\n'), { x: 0.68, y: 1.55, w: 11.9, h: 5.2, fontSize: 16, color: dark, valign: 'top', fit: 'shrink' });
  const data = await story.write({ outputType: 'nodebuffer', compression: true });
  if (data instanceof Uint8Array) return Buffer.from(data);
  if (data instanceof ArrayBuffer) return Buffer.from(data);
  throw new Error('Presentation was not returned as bytes.');
}

export async function generateDocument(value: DocumentRequest, available: DocumentCitation[], locale: Locale) {
  const plan = documentRequestSchema.parse(value);
  const provenance = plan.citations.map((citation) => available.find((source) => source.citation === citation));
  if (provenance.some((source) => !source)) throw new Error('Document requested an unavailable source.');
  const sources = provenance.filter((source): source is DocumentCitation => source !== undefined);
  const text = JSON.stringify([plan.title, plan.sections, plan.tables]);
  if ([...text.matchAll(/\[(S\d+)\]/gu)].some((match) => !sources.some((source) => source.citation === match[1]))) throw new Error('Document text contains an unbound citation.');
  const compiler = { pdf, docx: word, xlsx: writeWorkbook, pptx: slides }[plan.format];
  const bytes = await compiler(plan, sources, locale);
  const checked = await inspectArtifact(plan.format, bytes);
  if (!checked) throw new Error('Generated document failed format validation.');
  return { bytes, provenance: sources, excerpt: checked.excerpt };
}
