'use client';
import { z } from 'zod';
import { Input } from './ui/fields';
import { Choice } from './ui/choice';
import { useId, type ReactNode } from 'react';
const spec = z.object({
  properties: z.record(
    z.string(),
    z.object({
      type: z.string().optional(),
      enum: z.array(z.string()).optional(),
      description: z.string().optional(),
    }),
  ),
  required: z.array(z.string()).optional(),
});
export function McpCard({
  inputs,
  value,
  edit,
  children,
}: {
  inputs?: string;
  value: string;
  edit: (v: string) => void;
  children?: ReactNode;
}) {
  const id = useId();
  let schema, params;
  try {
    schema = spec.parse(JSON.parse(inputs ?? '{}'));
    params = z.record(z.string(), z.unknown()).parse(JSON.parse(value));
  } catch {
    return null;
  }
  const entries = Object.entries(schema.properties);
  if (
    !entries.length ||
    entries.length > 24 ||
    entries.some(
      ([key, p]) =>
        Object.hasOwn(Object.prototype, key) ||
        /secret|password|token|key|cookie|credential/iu.test(key) ||
        !['integer', 'string', 'number', 'boolean'].includes(p.type ?? ''),
    )
  )
    return null;
  const fields = params;
  return (
    <fieldset className="my-2 grid gap-2 rounded-xl border p-3">
      {entries.map(([key, p], i) => {
        const update = (v: string) => {
          const next = { ...fields };
          if (!v) delete next[key];
          else next[key] = p.type === 'boolean' ? v === 'true' : p.type === 'string' ? v : Number(v);
          edit(JSON.stringify(next, null, 2));
        };
        const choices = p.type === 'boolean' ? ['true', 'false'] : p.enum;
        const val = String(fields[key] ?? '');
        return (
          <label key={key} className="min-w-0 break-words">
            {key}
            {schema.required?.includes(key) ? ' *' : ''}
            {p.description && <span className="block text-xs text-muted-foreground">{p.description}</span>}
            {choices?.length ? (
              <Choice
                id={id + i}
                value={val || '__unset__'}
                onChange={(v) => update(v === '__unset__' ? '' : v)}
                items={[
                  { value: '__unset__', label: '—' },
                  ...choices.filter(Boolean).map((v) => ({ label: v, value: v })),
                ]}
              />
            ) : (
              <Input
                type={p.type === 'string' ? 'text' : 'number'}
                value={val}
                onChange={(e) => update(e.target.value)}
              />
            )}
          </label>
        );
      })}
      {children}
    </fieldset>
  );
}
