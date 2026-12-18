import { posix } from 'node:path';
import { crc32 } from 'node:zlib';
import { artifactLimits, type ArtifactFormat, type DocumentFormat } from '@overdot/core';
import { SaxesParser } from 'saxes';
import { fromBuffer, type Entry, type ZipFile } from 'yauzl';

const decoder = new TextDecoder('utf-8', { fatal: true });
const office = {
  docx: { main: 'word/document.xml', root: 'document', type: 'wordprocessingml.document.main+xml', text: /^(?:word\/document|word\/header\d+|word\/footer\d+)\.xml$/u },
  xlsx: { main: 'xl/workbook.xml', root: 'workbook', type: 'spreadsheetml.sheet.main+xml', text: /^xl\/(?:sharedStrings|worksheets\/sheet\d+)\.xml$/u },
  pptx: { main: 'ppt/presentation.xml', root: 'presentation', type: 'presentationml.presentation.main+xml', text: /^ppt\/slides\/slide\d+\.xml$/u },
} as const;

const bounds = { entries: 200, total: 12 * 1024 * 1024, xml: 850_000 } as const;
const rejected = /(?:^|\/)(?:activex|embeddings|customui|macros?|vbaproject|externallinks|connections|querytables)(?:\/|\.|$)/iu;
const activePart = /macroenabled|vbaproject|activex|oleobject|externallink|externaldata|webextension|customui|querytable|vml|connection/iu;
const activeTag = /^(?:object|oleObj|control|webExtension|altChunk|attachedTemplate|instrText|fldSimple|fldChar|externalReference|externalReferences|externalData|connection|connections|definedName|conditionalFormatting|dataValidation|hyperlink|hlinkClick|hlinkMouseOver|script|audioFile|videoFile)$/iu;
const packageNamespace = 'http://schemas.openxmlformats.org/package/2006/relationships/';
const documentNamespace = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
const documentRelationships = new Set(['officeDocument', 'extended-properties', 'custom-properties', 'styles', 'numbering', 'settings', 'webSettings', 'fontTable', 'theme', 'footnotes', 'endnotes', 'header', 'footer', 'worksheet', 'sharedStrings', 'calcChain', 'table', 'drawing', 'chart', 'presProps', 'viewProps', 'tableStyles', 'slide', 'slideLayout', 'slideMaster', 'notesSlide', 'notesMaster']);
const allowedRelationship = (type: string) => type === `${packageNamespace}metadata/core-properties` || (type.startsWith(documentNamespace) && documentRelationships.has(type.slice(documentNamespace.length)));

function openZip(bytes: Buffer) {
  return new Promise<ZipFile>((resolve, reject) => {
    fromBuffer(bytes, { lazyEntries: true, autoClose: false, validateEntrySizes: true, strictFileNames: true }, (error, zip) => error || !zip ? reject(error ?? new Error('Invalid archive.')) : resolve(zip));
  });
}

function nextEntry(zip: ZipFile) {
  return new Promise<Entry | undefined>((resolve, reject) => {
    const clean = () => { zip.off('entry', entry); zip.off('end', end); zip.off('error', fail); };
    function entry(value: Entry) { clean(); resolve(value); }
    function end() { clean(); resolve(undefined); }
    function fail(error: Error) { clean(); reject(error); }
    zip.once('entry', entry).once('end', end).once('error', fail);
    zip.readEntry();
  });
}

async function xmlEntry(zip: ZipFile, entry: Entry) {
  if (entry.uncompressedSize > bounds.xml) throw new Error('Office XML limit exceeded.');
  const stream = await new Promise<NodeJS.ReadableStream>((resolve, reject) => zip.openReadStream(entry, (error, value) => error || !value ? reject(error ?? new Error('Office XML unavailable.')) : resolve(value)));
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of stream) {
    const bytes = Buffer.from(chunk);
    length += bytes.byteLength;
    if (length > bounds.xml) throw new Error('Office XML limit exceeded.');
    chunks.push(bytes);
  }
  const bytes = Buffer.concat(chunks, length);
  if (length !== entry.uncompressedSize || crc32(bytes) !== entry.crc32) throw new Error('Archive digest mismatch.');
  return decoder.decode(bytes);
}

function extractXml(input: string, name: string, takeText: boolean) {
  const parser = new SaxesParser();
  const contentTypes = new Map<string, string>();
  const parts: string[] = [];
  let root = '';
  let depth = 0;
  let capturing = 0;
  let count = 0;
  let length = 0;
  let formula = '';
  let formulaDepth = 0;
  const targets = new Map<string, { type: string; part: string }>();
  parser.on('doctype', () => { throw new Error('Document type declarations are not supported.'); });
  parser.on('processinginstruction', () => { throw new Error('Office processing instructions are not supported.'); });
  parser.on('opentag', ({ name: tag, attributes }) => {
    depth++;
    const local = tag.split(':').at(-1) ?? '';
    if (!root) root = local;
    if (depth > 96 || ++count > 65_000 || activeTag.test(local) || Object.keys(attributes).some((key) => /^(?:action|href|src)$/iu.test(key.split(':').at(-1) ?? ''))) throw new Error('Unsupported Office XML.');
    if (name === '[Content_Types].xml' && (local === 'Override' || local === 'Default')) {
      const part = local === 'Override' ? attributes.PartName : attributes.Extension;
      const type = attributes.ContentType;
      const unused = local === 'Default' && /^[a-z0-9]+$/iu.test(part ?? '') && !/^(?:xml|rels)$/iu.test(part ?? '') && /^(?:image\/(?:bmp|gif|jpe?g|png|svg\+xml)|video\/mp4|application\/vnd\.openxmlformats-officedocument\.(?:vmlDrawing|obfuscatedFont|spreadsheetml\.sheet))$/u.test(type ?? '');
      if (!part || !type || contentTypes.has(part) || (!unused && (activePart.test(type) || !/^application\/(?:xml|vnd\.openxmlformats-[a-zA-Z0-9.+-]+)$/u.test(type)))) throw new Error('Unsupported Office content type.');
      contentTypes.set(part, type);
    }
    if (name.endsWith('.rels') && local === 'Relationship') {
      const { Type: type, Target: target, TargetMode: mode, Id: id } = attributes;
      if (!id || !type || !target || targets.has(id) || !allowedRelationship(type) || (mode !== undefined && mode !== 'Internal') || !/^\/?[A-Za-z0-9_.\/-]+$/u.test(target) || target.includes('//')) throw new Error('Unsupported Office relationship.');
      const basedir = name === '_rels/.rels' ? '' : posix.dirname(posix.dirname(name));
      const part = posix.normalize(target.startsWith('/') ? target.slice(1) : posix.join(basedir, target));
      if (part.startsWith('..') || part.startsWith('/') || part.endsWith('/')) throw new Error('Office relationship escapes the archive.');
      targets.set(id, { type, part });
    }
    if (name.startsWith('xl/worksheets/') && local === 'f') {
      if (formulaDepth || Object.keys(attributes).length) throw new Error('Unsupported workbook formula.');
      formulaDepth = depth; formula = '';
    }
    if (takeText && (local === 't' || local === 'v')) capturing = depth;
  });
  parser.on('text', (value) => {
    if (formulaDepth) { formula += value; if (formula.length > 38) throw new Error('Unsupported workbook formula.'); }
    if (capturing && value.trim() && length < artifactLimits.preview) {
      const remaining = artifactLimits.preview - length;
      const part = value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/gu, '').slice(0, remaining);
      parts.push(part);
      length += part.length + 1;
    }
  });
  parser.on('cdata', () => { throw new Error('Office CDATA is not supported.'); });
  parser.on('closetag', () => {
    if (capturing === depth) capturing = 0;
    if (formulaDepth === depth) {
      if (!/^SUM\([A-H][1-9][0-9]?:[A-H][1-9][0-9]?\)$/u.test(formula)) throw new Error('Unsupported workbook formula.');
      formulaDepth = 0;
    }
    depth--;
  });
  parser.write(input).close();
  if (name.endsWith('.rels') && root !== 'Relationships') throw new Error('Invalid Office relationships.');
  return { root, contentTypes, targets: [...targets.values()], text: parts.join('\n') };
}

async function inspectOffice(format: Exclude<DocumentFormat, 'pdf'>, bytes: Buffer) {
  if (bytes.subarray(0, 4).toString('hex') !== '504b0304') return undefined;
  const zip = await openZip(bytes);
  zip.on('error', () => undefined);
  const shape = office[format];
  const seen = new Set<string>();
  const texts = new Map<string, string>();
  let total = 0;
  const pendingTargets: string[] = [];
  let detected = false;
  let validRoot = false;
  let validLink = false;
  try {
    if (zip.entryCount < 3 || zip.entryCount > bounds.entries) return undefined;
    let entry = await nextEntry(zip);
    while (entry) {
      const name = entry.fileName;
      const kind = (entry.externalFileAttributes >>> 16) & 0o170000;
      const folder = name.endsWith('/');
      if (name.length > 180 || !/^[a-zA-Z0-9_+./\[\]-]+$/u.test(name) || name.includes('//') || name.split('/').some((part) => part === '.' || part === '..') || name.startsWith('/') || seen.has(name.toLowerCase()) ||
        (folder ? entry.uncompressedSize !== 0 || ![0, 0o040000].includes(kind) : ![0, 0o100000].includes(kind) || rejected.test(name) || !/\.(?:xml|rels)$/u.test(name)) ||
        (entry.generalPurposeBitFlag & 1) || ![0, 8].includes(entry.compressionMethod)) return undefined;
      seen.add(name.toLowerCase());
      total += entry.uncompressedSize;
      if (total > bounds.total || entry.uncompressedSize > bounds.xml || entry.uncompressedSize > Math.max(60_000, entry.compressedSize * 180)) return undefined;
      if (!folder) {
        const takeText = shape.text.test(name) && texts.size < 12;
        const parsed = extractXml(await xmlEntry(zip, entry), name, takeText);
        pendingTargets.push(...parsed.targets.map(({ part }) => part));
        if (name === '_rels/.rels') validLink = parsed.targets.some(({ type, part }) => type === `${documentNamespace}officeDocument` && part === shape.main);
        if (name === '[Content_Types].xml') detected = parsed.root === 'Types' && parsed.contentTypes.get(`/${shape.main}`) === `application/vnd.openxmlformats-officedocument.${shape.type}`;
        if (name === shape.main) validRoot = parsed.root === shape.root;
        if (takeText) texts.set(name, parsed.text);
      }
      entry = await nextEntry(zip);
    }
    if (!detected || !validRoot || !validLink || pendingTargets.some((target) => !seen.has(target.toLowerCase()))) return undefined;
    const content = [...texts.entries()].sort(([a],[b]) => a.localeCompare(b, 'en')).map(([, text]) => text).filter(Boolean).join('\n\n').slice(0, artifactLimits.preview).trim();
    return { excerpt: content || null };
  } finally { zip.close(); }
}

function pdfEnvelope(bytes: Buffer) {
  if (!/^%PDF-(?:1\.[0-7]|2\.0)[\r\n]/u.test(bytes.subarray(0, 18).toString('latin1'))) return false;
  const end = bytes.subarray(Math.max(0, bytes.length - 4096)).toString('latin1');
  const pointer = /startxref\s+(\d{1,9})\s+%%EOF\s*$/u.exec(end)?.[1];
  if (!pointer) return false;
  const offset = Number(pointer);
  return offset > 8 && offset < bytes.length && /^(?:xref\s|\d+\s+\d+\s+obj\b)/u.test(bytes.subarray(offset, offset + 45).toString('latin1'));
}

function boundedCsv(text: string) {
  let quoted = false;
  let after = false;
  let start = 0;
  const safeCell = (end: number) => {
    const cell = text.slice(start, end).replace(/^"|"$/gu, '').trim();
    return !/^[=+@\-\uFF1D\uFF0B\uFF0D\uFF20]/u.test(cell) || /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/u.test(cell);
  };
  for (let i = 0; i < text.length; i++) {
    const token = text[i];
    if (quoted) {
      if (token === '"' && text[i + 1] === '"') i++;
      else if (token === '"') { quoted = false; after = true; }
    } else if (token === ',' || token === '\r' || token === '\n') {
      if (!safeCell(i)) return false;
      start = i + 1; after = false;
    } else if (after) return false;
    else if (token === '"') { if (i !== start) return false; quoted = true; }
  }
  return !quoted && safeCell(text.length);
}

export async function inspectArtifact(format: ArtifactFormat, bytes: Buffer): Promise<{ excerpt: string | null } | undefined> {
  if (!bytes.length || bytes.length > artifactLimits.bytes) return undefined;
  try {
    if (format === 'pdf') return pdfEnvelope(bytes) ? { excerpt: null } : undefined;
    if (format === 'docx' || format === 'xlsx' || format === 'pptx') return await inspectOffice(format, bytes);
    const text = decoder.decode(bytes);
    if (!text.trim() || /[\x00-\x08\x0b\x0c\x0e-\x1f]/u.test(text)) return undefined;
    if (format === 'json') JSON.parse(text);
    if (format === 'csv' && !boundedCsv(text)) return undefined;
    return { excerpt: text.slice(0, artifactLimits.preview) };
  } catch { return undefined; }
}
