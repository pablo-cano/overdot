import type { DocumentCitation, DocumentRequest, Locale } from '@overdot/core';
import Zip from 'jszip';
import { embedWorkbookCharts } from './charts';

const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const namespace = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const relationships = 'http://schemas.openxmlformats.org/package/2006/relationships';
const content = 'application/vnd.openxmlformats-officedocument.';
const label = {
  en: { overview: 'Overview', sources: 'Sources', total: 'Total', reference: 'Reference', url: 'Source URL' },
  it: { overview: 'Riepilogo', sources: 'Fonti', total: 'Totale', reference: 'Riferimento', url: 'URL di origine' },
  fr: { overview: 'Aperçu', sources: 'Sources', total: 'Total', reference: 'Référence', url: 'URL source' },
  de: { overview: 'Übersicht', sources: 'Quellen', total: 'Gesamt', reference: 'Verweis', url: 'Quell-URL' },
  ko: { overview: '개요', sources: '출처', total: '합계', reference: '참조', url: '출처 URL' },
  es: { overview: 'Resumen', sources: 'Fuentes', total: 'Total', reference: 'Referencia', url: 'URL de origen' },
} as const;
const escaped = (value: string) => value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udfff]/gu, '').replace(/[&<>"']/gu, (char) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&apos;' })[char]!);
const col = (index: number) => String.fromCharCode(65 + index);
const link = (id: string, type: string, target: string, external = office) => `<Relationship Id="${id}" Type="${external}/${type}" Target="${target}"/>`;
const rels = (entries: string[]) => `${declaration}<Relationships xmlns="${relationships}">${entries.join('')}</Relationships>`;
const override = (part: string, kind: string) => `<Override PartName="/${part}" ContentType="${kind}"/>`;

const styles = `<styleSheet xmlns="${namespace}">
  <fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="16"/><color rgb="FF154637"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
  <fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
  <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
  <xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="4" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/></cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="0"/><tableStyles count="0" defaultTableStyle="TableStyleMedium4" defaultPivotStyle="PivotStyleLight16"/>
</styleSheet>`;

type Cell = { value: string | number | null; style?: number; sum?: { from: number; to: number } };
const cells = (values: (string | number | null)[], style?: number) => values.map((value) => ({ value, style: typeof value === 'number' && style === 3 ? 4 : style }));

export async function writeWorkbook(plan: DocumentRequest, sources: DocumentCitation[], locale: Locale) {
  const zip = new Zip();
  const strings = new Map<string, number>();
  const names: string[] = [];
  const types = [override('docProps/core.xml','application/vnd.openxmlformats-package.core-properties+xml'), ...['workbook','styles','sharedStrings'].map((part) => override(`xl/${part}.xml`, `${content}spreadsheetml.${part === 'workbook' ? 'sheet.main' : part}+xml`))];
  function sheet(name: string, widths: number[], rows: Cell[][], table?: DocumentRequest['tables'][number], tableId = 0) {
    names.push(name);
    const index = names.length;
    const rowXml = rows.map((row, r) => `<row r="${r + 1}">${row.map(({ value, style, sum }, c) => {
      if (value === null) return '';
      const address = col(c) + (r + 1);
      if (typeof value === 'number') return `<c r="${address}"${style ? ` s="${style}"` : ''}>${sum ? `<f>SUM(${col(c)}${sum.from}:${col(c)}${sum.to})</f>` : ''}<v>${value}</v></c>`;
      if (!strings.has(value)) strings.set(value, strings.size);
      return `<c r="${address}" t="s"${style ? ` s="${style}"` : ''}><v>${strings.get(value)}</v></c>`;
    }).join('')}</row>`).join('');
    const relation = table ? '<tableParts count="1"><tablePart r:id="rId1"/></tableParts>' : '';
    const view = table ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : '';
    zip.file(`xl/worksheets/sheet${index}.xml`, `${declaration}<worksheet xmlns="${namespace}" xmlns:r="${office}">${view}<cols>${widths.map((w, i) => `<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rowXml}</sheetData>${relation}</worksheet>`);
    types.push(override(`xl/worksheets/sheet${index}.xml`, `${content}spreadsheetml.worksheet+xml`));
    if (!table) return;
    const range = `A3:${col(table.headers.length - 1)}${table.rows.length + 3}`;
    const tableName = `OverdotTable${tableId}`;
    zip.file(`xl/tables/table${tableId}.xml`, `${declaration}<table xmlns="${namespace}" id="${tableId}" name="${tableName}" displayName="${tableName}" ref="${range}" totalsRowShown="0"><autoFilter ref="${range}"/><tableColumns count="${table.headers.length}">${table.headers.map((value, i) => `<tableColumn id="${i+1}" name="${escaped(value)}"/>`).join('')}</tableColumns><tableStyleInfo name="TableStyleMedium4" showRowStripes="1"/></table>`);
    zip.file(`xl/worksheets/_rels/sheet${index}.xml.rels`, rels([link('rId1','table',`../tables/table${tableId}.xml`)]));
    types.push(override(`xl/tables/table${tableId}.xml`, `${content}spreadsheetml.table+xml`));
  }
  sheet(label[locale].overview, [32, 90], [cells([plan.title],1), ...plan.sections.flatMap((section) => [cells([section.heading],2), ...[...section.paragraphs, ...section.bullets].map((value) => cells([null,value],3))])]);
  for (const [index, table] of plan.tables.entries()) {
    const rows: Cell[][] = [cells([table.title],1), [], cells(table.headers,2), ...table.rows.map((row) => cells(row,3))];
    if (table.totalColumns?.length) {
      const totals: Cell[] = table.headers.map((_, column) => table.totalColumns?.includes(column) ? { value: table.rows.reduce((sum, row) => sum + Number(row[column]), 0), style: 5, sum: { from: 4, to: table.rows.length + 3 } } : { value: column === 0 ? label[locale].total : null, style: 2 });
      rows.push(totals);
      if (table.totalColumns.includes(0)) rows.push(cells([label[locale].total],2));
    }
    sheet(`Data ${index + 1}`, table.headers.map((value) => Math.min(42, Math.max(17, value.length + 4))), rows, table, index + 1);
  }
  if (sources.length) sheet(label[locale].sources, [15, 55, 88], [cells([label[locale].reference,label[locale].sources,label[locale].url],2), ...sources.map((source) => cells([source.citation, source.title, source.url],3))]);
  zip.file('[Content_Types].xml', `${declaration}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>${types.join('')}</Types>`);
  zip.file('_rels/.rels', rels([link('rId1','officeDocument','xl/workbook.xml'),link('rId2','metadata/core-properties','docProps/core.xml',relationships)]));
  zip.file('docProps/core.xml', `${declaration}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${escaped(plan.title)}</dc:title><dc:creator>Overdot</dc:creator></cp:coreProperties>`);
  zip.file('xl/workbook.xml', `${declaration}<workbook xmlns="${namespace}" xmlns:r="${office}"><bookViews><workbookView/></bookViews><sheets>${names.map((name,i) => `<sheet name="${escaped(name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets></workbook>`);
  zip.file('xl/_rels/workbook.xml.rels', rels([...names.map((_,i) => link(`rId${i+1}`,'worksheet',`worksheets/sheet${i+1}.xml`)),link('rStyles','styles','styles.xml'),link('rStrings','sharedStrings','sharedStrings.xml')]));
  zip.file('xl/styles.xml', declaration + styles);
  zip.file('xl/sharedStrings.xml', `${declaration}<sst xmlns="${namespace}" uniqueCount="${strings.size}">${[...strings.keys()].map((value) => `<si><t xml:space="preserve">${escaped(value)}</t></si>`).join('')}</sst>`);
  return embedWorkbookCharts(await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }), plan.tables);
}
