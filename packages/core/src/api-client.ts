import { z } from 'zod';
import { operations, type Operation, type Input, type Output } from './v1';
export type RequestOptions = {
  signal?: AbortSignal;
  idempotencyKey?: string;
  timeoutMs?: number;
  retries?: number;
};
export type ClientOptions = { baseUrl: string; apiKey: string; timeoutMs?: number };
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
export function apiTransport(config: ClientOptions) {
  const base = localOrSecure(config.baseUrl);
  const token = config.apiKey;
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
          n >= Math.min(options.retries ?? 1, 2) ||
          !(error instanceof TypeError || (error instanceof ApiFailure && [502, 503, 504].includes(error.status)))
        )
          throw error;
        await new Promise((resolve) => setTimeout(resolve, 150 * (n + 1)));
      }
    }
  };
}
