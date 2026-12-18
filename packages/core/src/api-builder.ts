import { z } from 'zod';
import { manualServer, apiRead } from './studio';
const safeKey = z
  .string()
  .regex(/^[A-Za-z][\w.-]{0,48}$/u)
  .refine(
    (k) =>
      k
        .split('.')
        .every((part) => part.length > 0 && !Object.hasOwn(Object.prototype, part) && part !== 'prototype') &&
      !/(?:token|secret|password|credential|cookie|authorization|signature|api[-_]?key)/iu.test(k),
  );
const field = z.object({
  name: safeKey,
  location: z.enum(['path', 'query', 'body']),
  type: z.enum(['string', 'number', 'integer', 'boolean']),
  required: z.boolean(),
  path: z.array(safeKey).min(1).max(5).optional(),
  requiredIf: safeKey.optional(),
  repeated: z.boolean().optional(),
  choices: z.array(z.string().max(120)).max(25),
});
export const apiDefinition = z
  .array(
    z.strictObject({
      tool: apiRead.shape.tool,
      url: manualServer.shape.url,
      method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']),
      fields: z.array(field).max(24),
    }),
  )
  .min(1)
  .max(64);
export type ApiDefinition = z.infer<typeof apiDefinition>;
const map = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const list = (v: unknown) => (Array.isArray(v) ? (v as unknown[]) : []);
export function compileApi(raw: string, omitted: string[] = []): ApiDefinition {
  if (raw.length > 500000) return [];
  try {
    const doc = map(JSON.parse(raw));
    if (!String(doc.openapi).startsWith('3.')) return [];
    const base = manualServer.shape.url.parse(map(list(doc.servers)[0]).url).replace(/\/$/u, '');
    const resolve = (v: unknown) => {
      const ref = map(v).$ref;
      if (!ref) return map(v);
      if (
        typeof ref !== 'string' ||
        !/^#\/components\/(?:schemas|parameters|requestBodies)\/[\w.-]+$/u.test(ref)
      )
        throw Error();
      const node = ref
        .slice(2)
        .split('/')
        .reduce((a, k) => map(a[k]), doc);
      if (!Object.keys(node).length) throw Error();
      return node;
    };
    const output: ApiDefinition = [];
    for (const [path, value] of Object.entries(map(doc.paths))) {
      const invalidPath = !/^\/(?!\/)[\w./{}~-]*$/u.test(path) || path.includes('..');
      for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const) {
        const group = map(value),
          entry = map(group[method.toLowerCase()]);
        if (!Object.keys(entry).length) continue;
        try {
          if (invalidPath || output.length >= 64) throw Error();
          const fields: ApiDefinition[number]['fields'] = [];
          const add = (
            name: unknown,
            location: unknown,
            schema: unknown,
            required: boolean,
            path?: string[],
            requiredIf?: string,
          ) => {
            const node = resolve(schema);
            if (node.oneOf || node.anyOf || node.allOf || node.properties) throw Error();
            const repeated = node.type === 'array';
            if (repeated && (location !== 'body' || !node.items)) throw Error();
            const data = repeated ? resolve(node.items) : node;
            if (data.properties || data.oneOf || data.allOf || data.anyOf) throw Error();
            const f = field.parse({
              name,
              path,
              requiredIf,
              repeated: repeated || undefined,
              location,
              required,
              type: data.type ?? 'string',
              choices: list(data.enum).map(String),
            });
            if (fields.some((other) => other.name === f.name)) throw Error();
            fields.push(f);
          };
          for (const v of [...list(group.parameters), ...list(entry.parameters)]) {
            const p = resolve(v);
            if (p.in === 'header' && !p.required) continue;
            add(p.name, p.in, p.schema, p.in === 'path' || p.required === true);
          }
          for (const match of path.matchAll(/\{([\w.-]+)\}/gu)) {
            if (!fields.some((f) => f.location === 'path' && f.name === match[1]))
              add(match[1], 'path', {}, true);
          }
          if (entry.requestBody) {
            if (method === 'GET') throw Error();
            const content = map(resolve(entry.requestBody).content);
            const body = resolve(map(content['application/json']).schema);
            if (!body.properties) throw Error();
            let count = 0;
            const walk = (schema: Record<string, unknown>, parents: string[], optional?: string) => {
              if (
                parents.length >= 5 ||
                schema.oneOf ||
                schema.allOf ||
                schema.anyOf ||
                !Object.keys(map(schema.properties)).length
              )
                throw Error();
              for (const [key, item] of Object.entries(map(schema.properties))) {
                if (++count > 48 || key.includes('.')) throw Error();
                const data = resolve(item);
                if (data.readOnly === true) continue;
                const keys = [...parents, safeKey.parse(key)],
                  name = keys.join('.');
                const required = list(schema.required).includes(key);
                if (data.properties) walk(data, keys, required ? optional : name);
                else add(name, 'body', data, required && !optional, keys, required ? optional : undefined);
              }
            };
            walk(body, []);
          }
          const tool = String(entry.operationId || method.toLowerCase() + path)
            .replace(/[^\w.-]/gu, '_')
            .slice(0, 80);
          if (output.some((o) => o.tool === tool)) throw Error();
          const parsed = apiDefinition.element.parse({ tool, method, url: base + path, fields });
          output.push(parsed);
        } catch {
          if (omitted.length < 100) omitted.push(method + ' ' + path.slice(0, 140));
          continue;
        }
      }
    }
    return output;
  } catch {
    return [];
  }
}
export const apiValues = z.record(
  safeKey,
  z
    .string()
    .max(360)
    .refine((v) => !/\p{C}/u.test(v)),
);
export function materialize(op: ApiDefinition[number], values: Record<string, string>) {
  let url = op.url;
  const query: Record<string, string> = {},
    body: Record<string, unknown> = {};
  apiValues.parse(values);
  if (Object.keys(values).some((key) => !op.fields.some((f) => f.name === key))) throw Error();
  for (const f of op.fields) {
    const v = values[f.name];
    if (!v && !f.required) {
      if (f.requiredIf && Object.entries(values).some(([k, x]) => x && k.startsWith(f.requiredIf + '.')))
        throw Error();
      continue;
    }
    const parse = (input: unknown) => {
      if (input === null || typeof input === 'object') throw Error();
      const raw = String(input);
      if (
        !raw.trim() ||
        (f.choices.length && !f.choices.includes(raw)) ||
        (f.type === 'boolean' && !['true', 'false'].includes(raw)) ||
        (f.type === 'integer' && !Number.isSafeInteger(Number(raw))) ||
        (f.type === 'number' && !Number.isFinite(Number(raw)))
      )
        throw Error();
      return f.type === 'boolean' ? raw === 'true' : f.type === 'string' ? raw : Number(raw);
    };
    if (!v) throw Error();
    const converted = f.repeated
      ? z
          .array(z.union([z.string(), z.boolean(), z.number()]))
          .max(60)
          .parse(JSON.parse(v))
          .map(parse)
      : parse(v);
    if (f.location === 'path') {
      if (!/^[\w.~-]+$/u.test(v) || v === '.' || v === '..') throw Error();
      url = url.replaceAll('{' + f.name + '}', v);
    } else if (f.location === 'query') query[f.name] = v;
    else {
      const parts = f.path ?? [f.name];
      if (parts.join('.') !== f.name) throw Error();
      let parent = body;
      for (const part of parts.slice(0, -1)) {
        safeKey.parse(part);
        if (!Object.hasOwn(parent, part)) parent[part] = {};
        const child = parent[part];
        if (!child || typeof child !== 'object' || Array.isArray(child)) throw Error();
        parent = child as Record<string, unknown>;
      }
      const last = safeKey.parse(parts.at(-1));
      if (Object.hasOwn(parent, last)) throw Error();
      parent[last] = converted;
    }
  }
  if (/[{}]/u.test(url)) throw Error();
  const target = new URL(manualServer.shape.url.parse(url));
  for (const [name, v] of Object.entries(query)) target.searchParams.set(name, v);
  return {
    target: target.href,
    method: op.method,
    body: op.fields.some((f) => f.location === 'body') ? JSON.stringify(body) : undefined,
    query,
    url,
  };
}
