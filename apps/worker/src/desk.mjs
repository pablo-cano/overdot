import { createInterface } from 'node:readline';
import { readFileSync, writeFileSync, readdirSync, renameSync, unlinkSync, existsSync } from 'node:fs';
const ui = 'ui://desk/summary';
const fields = {
  file: { type: 'string', pattern: '^[a-zA-Z0-9_-]+[.](txt|csv|json|md)$' },
  text: { type: 'string', maxLength: 12000 },
  revision: { type: 'integer', minimum: 0 },
};
const tools = Object.entries({
  list: [],
  read: ['file'],
  save: ['file', 'text', 'revision'],
  summarize: ['file'],
  watch: ['file'],
  pause: [],
  resume: [],
  checkpoint: ['file', 'revision'],
  restore: ['file', 'revision'],
  stop: [],
  remove: ['file', 'revision'],
}).map(([name, required]) => ({
  name,
  inputSchema: {
    type: 'object',
    properties: Object.fromEntries(required.map((k) => [k, fields[k]])),
    required,
    additionalProperties: false,
  },
  ...(name === 'list' ? { _meta: { ui: { resourceUri: ui } } } : {}),
}));
const safe = (f) => typeof f === 'string' && f.length <= 72 && new RegExp(fields.file.pattern, 'u').test(f);
const files = () => readdirSync('.').filter(safe).sort();
const load = (f) => JSON.parse(readFileSync(f, 'utf8'));
const store = (file, value) => {
  writeFileSync('.draft', JSON.stringify(value), { mode: 0o600 });
  renameSync('.draft', file);
};
function csv(input) {
  const delimiter = (input.split('\n')[0] ?? '').includes(';') ? ';' : ',';
  const rows = [];
  let row = [],
    value = '',
    quoted = false;
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (c === '"') {
      if (quoted && input[i + 1] === '"') {
        value += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && c === delimiter) {
      row.push(value);
      value = '';
    } else if (!quoted && c === '\n') {
      row.push(value.trimEnd());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      value = '';
    } else value += c;
  }
  if (row.length || value) rows.push([...row, value.trimEnd()]);
  return { rows, delimiter };
}
function summary(file) {
  const { text, revision } = load(file);
  const rows = text.split(/\r?\n/u).filter(Boolean);
  const result = {
    file,
    revision,
    lines: rows.length,
    words: text.trim().split(/\s+/u).filter(Boolean).length,
    characters: [...text].length,
  };
  if (file.endsWith('.csv')) {
    const { rows: records, delimiter } = csv(text);
    const keys = records[0] ?? [];
    result.totals = keys.slice(0, 24).flatMap((key, i) => {
      const values = records.slice(1).map((row) => {
        const cell = row[i]?.trim();
        return cell ? Number(delimiter === ';' ? cell.replace(',', '.') : cell) : NaN;
      });
      return values.length && values.every(Number.isFinite)
        ? [
            {
              key,
              total: values.reduce((a, b) => a + b, 0),
              count: values.length,
              min: Math.min(...values),
              max: Math.max(...values),
              average: values.reduce((a, b) => a + b, 0) / values.length,
            },
          ]
        : [];
    });
  }
  return result;
}
function tick() {
  if (!existsSync('.watch')) return;
  const { file, paused } = load('.watch');
  if (paused) return;
  if (safe(file) && existsSync(file)) store('.summary', { ...summary(file), at: new Date().toISOString() });
}
setInterval(tick, 30000).unref();
function run(name, { file, text, revision }) {
  if ((name === 'pause' || name === 'resume') && existsSync('.watch')) {
    store('.watch', { ...load('.watch'), paused: name === 'pause' });
    tick();
    return load('.watch');
  }
  if (name === 'list')
    return {
      checkpoints: files().filter((f) => existsSync('.backup-' + f)),
      paused: existsSync('.watch') && !!load('.watch').paused,
      files: files(),
      watch: existsSync('.summary') ? load('.summary') : null,
    };
  if (name === 'stop') {
    for (const f of ['.watch', '.summary']) if (existsSync(f)) unlinkSync(f);
    return { active: false };
  }
  if (!safe(file)) throw Error();
  if (name === 'checkpoint' || name === 'restore') {
    const current = load(file);
    if (revision !== current.revision) throw Error();
    if (name === 'checkpoint') {
      store('.backup-' + file, current);
      return { file, revision };
    }
    const saved = load('.backup-' + file);
    store('.backup-' + file, current);
    const result = run('save', { file, text: saved.text, revision });
    tick();
    return { ...result, text: saved.text };
  }
  if (name === 'save') {
    const previous = existsSync(file) ? load(file).revision : 0;
    if (
      previous !== revision ||
      (!previous && files().length >= 100) ||
      typeof text !== 'string' ||
      text.length > 12000
    )
      throw Error();
    const next = { text, revision: Math.max(previous + 1, Date.now()) };
    store(file, next);
    return { file, revision: next.revision };
  }
  if (name === 'read') return load(file);
  if (name === 'remove') {
    if (load(file).revision !== revision) throw Error();
    if (existsSync('.watch') && load('.watch').file === file) run('stop', {});
    if (existsSync('.backup-' + file)) unlinkSync('.backup-' + file);
    unlinkSync(file);
    return { file };
  }
  if (name === 'summarize') return summary(file);
  if (name === 'watch' && existsSync(file)) {
    store('.watch', { file });
    tick();
    return load('.summary');
  }
  throw Error();
}
function handle(method, params) {
  if (method === 'initialize')
    return {
      protocolVersion: params.protocolVersion,
      capabilities: { tools: {}, resources: {} },
      serverInfo: { name: 'desk', version: '1' },
    };
  if (method === 'tools/list') return { tools };
  if (method === 'resources/read' && params.uri === ui)
    return {
      contents: [
        {
          uri: ui,
          mimeType: 'text/html;profile=mcp-app',
          text:
            '<main><h2>Desk</h2><ul>' +
            files()
              .map((f) => '<li>' + f + '</li>')
              .join('') +
            '</ul></main>',
        },
      ],
    };
  if (method !== 'tools/call') throw Error();
  const data = run(params.name, params.arguments);
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }], structuredContent: data };
}
for await (const line of createInterface({ input: process.stdin })) {
  const message = JSON.parse(line);
  if (!message.id) continue;
  const reply = { jsonrpc: '2.0', id: message.id };
  try {
    reply.result = handle(message.method, message.params ?? {});
  } catch {
    reply.error = { code: -32602, message: 'Invalid operation or revision' };
  }
  process.stdout.write(JSON.stringify(reply) + '\n');
}
