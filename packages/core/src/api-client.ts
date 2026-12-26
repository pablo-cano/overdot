import { setTimeout as delay } from 'node:timers/promises';
import { quota } from './quota';
import { z } from 'zod';
import { operations, type Operation, type Input, type Output } from './v1';
export type RequestOptions = {
  signal?: AbortSignal;
  idempotencyKey?: string;
  timeoutMs?: number;
  retries?: number;
};
export type ClientOptions = { baseUrl: string; apiKey: string; concurrency?: number; timeoutMs?: number };
export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}
export function localOrSecure(base: string) {
  const url = new URL(base);
  if (
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    !(
      url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname))
    )
  )
    throw new ApiFailure(0, 'invalidOrigin');
  return url.origin;
}
export async function schedule(config: ClientOptions, priority: number, signal: AbortSignal) {
  const pool = quota(localOrSecure(config.baseUrl), config.apiKey);
  const release = await pool.acquire(priority, config.concurrency ?? 4, signal);
  return { release, observe: (r: Response) => pool.observe(r) };
}
export function apiTransport(config: ClientOptions) {
  const base = localOrSecure(config.baseUrl);
  const token = config.apiKey;
  config = { ...config };
  if (config.concurrency !== undefined) z.int().min(1).max(16).parse(config.concurrency);
  if (!token) throw new ApiFailure(0, 'missingCredential');
  return async function request<K extends Operation>(
    name: K,
    args: Input<K>,
    options: RequestOptions = {},
  ): Promise<Output<K>> {
    const op = operations[name];
    const values: Record<string, unknown> = { ...op.input.parse(args) };
    let path = op.path;
    if (path.includes('{id}')) {
      path = path.replace('{id}', String(values.id));
      delete values.id;
    }
    const url = new URL('/api/v1/' + path, base);
    if (!op.write)
      for (const [key, value] of Object.entries(values))
        if (value !== undefined) url.searchParams.set(key, String(value));
    const nonce = op.write ? z.uuid().parse(options.idempotencyKey ?? crypto.randomUUID()) : undefined;
    const signal = AbortSignal.timeout(options.timeoutMs ?? config.timeoutMs ?? 15000);
    const control = options.signal ? AbortSignal.any([options.signal, signal]) : signal;
    for (let n = 0; ; n++) {
      control.throwIfAborted();
      const slot = await schedule(
        config,
        op.write ? 0 : ['get_task', 'get_workflow_status', 'events'].includes(name) ? 2 : 1,
        control,
      );
      try {
        const reply = await fetch(url, {
          method: op.write ? 'POST' : 'GET',
          headers: {
            authorization: 'Bearer ' + token,
            ...(nonce && { 'content-type': 'application/json', 'idempotency-key': nonce }),
          },
          body: op.write ? JSON.stringify(values) : undefined,
          signal: control,
          redirect: 'error',
          credentials: 'omit',
          cache: 'no-store',
        });
        slot.observe(reply);
        if (!reply.ok) {
          const error = z
            .object({ error: z.string().regex(/^[A-Za-z]+$/) })
            .safeParse(await reply.json().catch(() => null));
          throw new ApiFailure(reply.status, error.success ? error.data.error : 'httpError');
        }
        return op.output.parse(await reply.json()) as Output<K>;
      } catch (error) {
        control.throwIfAborted();
        if (
          n >= Math.min(options.retries ?? 2, 4) ||
          !(
            error instanceof TypeError ||
            error instanceof SyntaxError ||
            (error instanceof ApiFailure && [429, 502, 503, 504].includes(error.status))
          )
        )
          throw error;
      } finally {
        slot.release();
      }
      await delay(150 * 2 ** n * (1 + Math.random()), undefined, { signal: control });
    }
  };
}
