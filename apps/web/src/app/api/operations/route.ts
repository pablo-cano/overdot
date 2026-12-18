import { createHash } from 'node:crypto';
import { apiDefinition, apiValues, materialize } from '@overdot/core';
import { publicMcpRequest } from '@overdot/core/public-request';
import { apiBundles } from '@overdot/db/workspace';
import { z } from 'zod';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

const input = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('list') }),
  z.strictObject({
    action: z.literal('save'),
    definition: apiDefinition,
    name: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .regex(/^[^\p{C}]+$/u),
  }),
  z.strictObject({ action: z.literal('remove'), id: z.uuid() }),
  z.strictObject({
    action: z.literal('run'),
    id: z.uuid(),
    index: z.int().nonnegative(),
    values: apiValues,
    approval: z.uuid().optional(),
    credential: z
      .string()
      .regex(/^[\x21-\x7E]{1,2048}$/u)
      .optional(),
  }),
]);
export function POST(request: Request) {
  return withMutation(request, input, async (_, owner, form, scope, session) => {
    if (scope.actorId !== owner) return apiError('forbidden');
    const repo = apiBundles(getDatabase(), owner);
    if (form.action === 'save' && !(await repo.save(form.name, form.definition))) return apiError('invalid');
    if (form.action === 'remove' && !(await repo.remove(form.id))) return apiError('notFound');
    const saved = await repo.list();
    if (form.action !== 'run') return json({ saved });
    const selected = saved.find((item) => item.id === form.id);
    if (!selected) return apiError('notFound');
    try {
      const op = apiDefinition.parse(selected.definition)[form.index];
      if (!op) return apiError('invalid');
      const { target, method, body, url } = materialize(op, form.values);
      if (method !== 'GET' && !process.env.OVERDOT_API_ACTIONS?.split(',').includes(method + ' ' + url))
        return apiError('forbidden');
      const digest = createHash('sha256')
        .update(JSON.stringify([session, form.id, form.index, target, method, body, form.credential]))
        .digest('hex');
      if (!form.approval) {
        const approval = await repo.reserve(url, method, digest);
        return approval ? json({ approval, target, method, body }) : apiError('busy');
      }
      if (!(await repo.consume(form.approval, digest))) return apiError('revisionConflict');
      try {
        const headers = new Headers({ accept: 'application/json' });
        if (body) headers.set('content-type', 'application/json');
        if (form.credential) headers.set('authorization', 'Bearer ' + form.credential);
        const response = await publicMcpRequest(
          new URL(target),
          headers,
          { method, body },
          AbortSignal.timeout(8000),
        );
        if (!response.ok) {
          await response.body?.cancel();
          return json({ uncertain: true, status: response.status });
        }
        const reader = response.body?.getReader(),
          chunks: Uint8Array[] = [];
        let size = 0;
        if (reader) {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if ((size += value.length) > 131072) {
              await reader.cancel();
              throw Error();
            }
            chunks.push(value);
          }
        }
        const clean = size
          ? JSON.stringify(
              JSON.parse(Buffer.concat(chunks).toString('utf8'), (k, v) =>
                /secret|token|password|api[-_]?key|authorization|cookie/iu.test(k) ? undefined : v,
              ),
              null,
              2,
            )
          : '';
        if (form.credential && clean.includes(form.credential)) throw Error();
        await repo.finish(form.approval);
        return json({ status: response.status, reading: clean.slice(0, 8000) });
      } catch {
        return json({ uncertain: true });
      }
    } catch {
      return apiError('invalid');
    }
  });
}
