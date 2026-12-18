import type { DocumentRequest } from '@overdot/core';
import Zip from 'jszip';

const main = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const drawing = 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing';
const chart = 'http://schemas.openxmlformats.org/drawingml/2006/chart';
const packageRelationships = 'http://schemas.openxmlformats.org/package/2006/relationships';
const preamble = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const xml = (value: string) => value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/gu, '').replace(/[&<>"']/gu, (char) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&apos;' })[char]!);
type Table = DocumentRequest['tables'][number];

export function chartData(table: Table) {
  const plan = table.chart;
  if (!plan) return undefined;
  return { ...plan, labels: table.rows.map((row) => String(row[plan.labelColumn])), values: table.rows.map((row) => Number(row[plan.valueColumn])), series: table.headers[plan.valueColumn]! };
}

function chartXml(title: string, series: string, labels: string[], values: number[], dataRange: (column: number) => string, labelColumn: number, valueColumn: number) {
  const points = (values: (string | number)[]) => `<c:ptCount val="${values.length}"/>${values.map((value, index) => `<c:pt idx="${index}"><c:v>${xml(String(value))}</c:v></c:pt>`).join('')}`;
  const category = 12890, value = 12891;
  const scaling = '<c:scaling><c:orientation val="minMax"/></c:scaling>';
  return `${preamble}<c:chartSpace xmlns:c="${chart}" xmlns:a="${main}"><c:chart>
    <c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>${xml(title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>
    <c:plotArea><c:layout/><c:barChart><c:barDir val="col"/><c:grouping val="clustered"/>
    <c:ser><c:idx val="0"/><c:order val="0"/><c:tx><c:v>${xml(series)}</c:v></c:tx><c:spPr><a:solidFill><a:srgbClr val="277656"/></a:solidFill></c:spPr>
    <c:cat><c:strRef><c:f>${xml(dataRange(labelColumn))}</c:f><c:strCache>${points(labels)}</c:strCache></c:strRef></c:cat>
    <c:val><c:numRef><c:f>${xml(dataRange(valueColumn))}</c:f><c:numCache><c:formatCode>General</c:formatCode>${points(values)}</c:numCache></c:numRef></c:val></c:ser>
    <c:axId val="${category}"/><c:axId val="${value}"/></c:barChart>
    <c:catAx><c:axId val="${category}"/>${scaling}<c:axPos val="b"/><c:tickLblPos val="nextTo"/><c:crossAx val="${value}"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/></c:catAx>
    <c:valAx><c:axId val="${value}"/>${scaling}<c:axPos val="l"/><c:majorGridlines/><c:numFmt formatCode="General" sourceLinked="1"/><c:tickLblPos val="nextTo"/><c:crossAx val="${category}"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>
    </c:plotArea><c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart></c:chartSpace>`;
}

const relationship = (type: 'drawing' | 'chart', target: string) => `<Relationship Id="rIdOverdotChart" Type="${office}/${type}" Target="${target}"/>`;

export async function embedWorkbookCharts(bytes: Buffer, tables: DocumentRequest['tables']) {
  if (!tables.some(({ chart }) => chart)) return bytes;
  const zip = await Zip.loadAsync(bytes);
  async function part(path: string) {
    const found = zip.file(path);
    if (!found) throw new Error('Chart packaging cannot locate its workbook part.');
    return found.async('string');
  }
  let content = await part('[Content_Types].xml');
  for (const [index, table] of tables.entries()) {
    const plan = chartData(table);
    if (!plan) continue;
    const number = index + 1;
    const worksheet = `xl/worksheets/sheet${number + 1}.xml`;
    const links = `xl/worksheets/_rels/sheet${number + 1}.xml.rels`;
    const sheet = await part(worksheet);
    const sheetLinks = await part(links);
    if (!sheet.includes('<tableParts') || !sheetLinks.includes('</Relationships>')) throw new Error('Chart packaging found an incompatible workbook.');
    const position = table.rows.length + 7;
    const point = (name: string, row: number, column: number) => `<xdr:${name}><xdr:col>${column}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${row}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:${name}>`;
    const dataRange = (column: number) => { const letter = String.fromCharCode(65 + column); return `'Data ${number}'!$${letter}$4:$${letter}$${table.rows.length + 3}`; };
    zip.file(worksheet, sheet.replace('<tableParts', `<drawing xmlns:r="${office}" r:id="rIdOverdotChart"/><tableParts`));
    zip.file(links, sheetLinks.replace('</Relationships>', `${relationship('drawing', `../drawings/drawing${number}.xml`)}</Relationships>`));
    zip.file(`xl/drawings/drawing${number}.xml`, `${preamble}<xdr:wsDr xmlns:xdr="${drawing}" xmlns:a="${main}" xmlns:r="${office}">
      <xdr:twoCellAnchor>${point('from', position, 0)}${point('to', position + 16, 8)}
      <xdr:graphicFrame><xdr:nvGraphicFramePr><xdr:cNvPr id="2" name="Overdot chart ${number}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>
      <xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${chart}"><c:chart xmlns:c="${chart}" r:id="rIdOverdotChart"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/>
      </xdr:twoCellAnchor></xdr:wsDr>`);
    zip.file(`xl/drawings/_rels/drawing${number}.xml.rels`, `${preamble}<Relationships xmlns="${packageRelationships}">${relationship('chart', `../charts/chart${number}.xml`)}</Relationships>`);
    zip.file(`xl/charts/chart${number}.xml`, chartXml(plan.title, plan.series, plan.labels, plan.values, dataRange, plan.labelColumn, plan.valueColumn));
    content = content.replace('</Types>', `<Override PartName="/xl/drawings/drawing${number}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/><Override PartName="/xl/charts/chart${number}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/></Types>`);
  }
  zip.file('[Content_Types].xml', content);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
