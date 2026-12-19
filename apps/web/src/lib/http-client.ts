import { apiErrorSchema, type ApiError } from '@overdot/core';
import { type ZodType, z } from 'zod';

const errorResponse = z.object({ error: apiErrorSchema });

export const post = <T>(path: string, values: unknown, schema: ZodType<T>, keepalive = false, signal?: AbortSignal) => mutate('POST', path, values, schema, keepalive, signal);

export const workspaceMutationHeaders = () => ({'x-overdot-workspace':document.getElementById('main')?.dataset.workspace ?? 'personal'});

export async function mutate<T>(method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, values: unknown, schema: ZodType<T>, keepalive = false, signal?: AbortSignal): Promise<{ data: T } | { error: ApiError }> {
  try {
    const response = await fetch(path, { method, keepalive, signal, headers: { 'Content-Type': 'application/json',...workspaceMutationHeaders() }, body: JSON.stringify(values) });
    const json: unknown = await response.json();
    if (!response.ok) return { error: errorResponse.safeParse(json).data?.error ?? 'unexpected' };
    return { data: schema.parse(json) };
  } catch {
    return { error: 'unexpected' };
  }
}
