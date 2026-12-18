import { createHash } from 'node:crypto';
import { Ajv } from 'ajv';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
export { publicMcpRequest } from './public-mcp';
import { publicMcpRequest } from './public-mcp';
import type { ConnectorProfile, Connector } from '@overdot/core';
import { z } from 'zod';

function validate(schema: Record<string, unknown>, value: unknown) {
  const wire = JSON.stringify(schema);
  if (
    wire.length > 32000 ||
    /"(?:pattern|patternProperties|\$ref|\$dynamicRef|\$data|__proto__|constructor)"\s*:/u.test(wire)
  )
    throw Error('Unsupported remote schema');
  const ajv = new Ajv({ strict: false, validateFormats: false, ownProperties: true, addUsedSchema: false });
  if (!ajv.validate(schema, value)) throw Error('Contract mismatch');
}

const current = z.object({
  timezone: z.string().regex(/^[A-Za-z0-9_+/-]{1,60}$/u),
  current_weather: z.object({
    temperature: z.number(),
    windspeed: z.number(),
    winddirection: z.number(),
    weathercode: z.number(),
    time: z.string().regex(/^[0-9T:-]+$/u),
  }),
});
export async function readMcp(
  profile: Omit<ConnectorProfile, 'auth'> & { auth: 'none' | 'header' | 'bearer' | 'basic' },
  location: { latitude: number; longitude: number },
  secret: string | undefined,
  stop: AbortSignal,
  manual?: Connector['manual'],
  approvedWrite?: { fingerprint: string; valid: () => Promise<boolean> },
) {
  const endpoint = new URL(profile.url);
  const local = new AbortController();
  const signal = AbortSignal.any([stop, local.signal, AbortSignal.timeout(15000)]);
  const client = new Client({ name: 'overdot', version: '1.0' });
  let remaining = 1_000_000;
  const request: typeof fetch = async (input, init) => {
    const target = new URL(input instanceof Request ? input.url : String(input));
    if (
      target.origin !== endpoint.origin ||
      target.username ||
      target.password ||
      target.hash ||
      (profile.transport === 'http' && endpoint.href !== target.href)
    )
      throw new Error('Endpoint rejected');
    const headers = new Headers(init?.headers);
    if (secret && profile.auth === 'bearer') headers.set('Authorization', 'Bearer ' + secret);
    if (secret && profile.auth === 'header') headers.set(manual?.header ?? 'X-API-Key', secret);
    if (secret && profile.auth === 'basic') headers.set('Authorization', 'Basic ' + secret);
    const combined = AbortSignal.any([signal, ...(init?.signal ? [init.signal] : [])]);
    const response = manual
      ? await publicMcpRequest(target, headers, init ?? {}, combined)
      : await fetch(input, {
          ...init,
          headers,
          signal: combined,
          redirect: 'error',
          credentials: 'omit',
        });
    if (!response.body) return response;
    const stream = response.body.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          remaining -= chunk.byteLength;
          if (remaining < 0) {
            local.abort();
            throw new Error('Response too large');
          }
          controller.enqueue(chunk);
        },
      }),
    );
    return new Response(stream, { status: response.status, headers: response.headers });
  };
  const transport =
    profile.transport === 'http'
      ? new StreamableHTTPClientTransport(endpoint, { fetch: request, requestInit: { redirect: 'error' } })
      : new SSEClientTransport(endpoint, {
          fetch: request,
          eventSourceInit: { fetch: request },
          requestInit: { redirect: 'error' },
        });
  try {
    await client.connect(transport, { signal, timeout: 8000 });
    const result = await client.listTools(undefined, { signal, timeout: 6000 });
    const cursors = new Set<string>();
    while (manual && result.nextCursor && result.tools.length < 64 && cursors.size < 8) {
      if (cursors.has(result.nextCursor)) throw Error('Invalid catalogue cursor');
      cursors.add(result.nextCursor);
      const page = await client.listTools({ cursor: result.nextCursor }, { signal, timeout: 6000 });
      result.tools.push(...page.tools);
      result.nextCursor = page.nextCursor;
    }
    const truncated = !!result.nextCursor || result.tools.length > 64;
    if (new Set(result.tools.map((x) => x.name)).size !== result.tools.length) throw Error('Duplicate tool');
    const tools = result.tools
      .map((t) => t.name)
      .filter((name) => /^[a-zA-Z0-9_.-]{1,80}$/u.test(name))
      .slice(0, 64);
    const discovered = manual
      ? result.tools
          .filter((x) => tools.includes(x.name))
          .slice(0, 64)
          .map((x) => {
            const schema = x.inputSchema;
            const inputs = JSON.stringify({ properties: schema.properties ?? {}, required: schema.required ?? [] })
              .replaceAll('\0', '')
              .slice(0, 1400);
            const readable =
              x.annotations?.readOnlyHint === true ||
              (x.annotations?.readOnlyHint === undefined &&
                /^(get|list|search|read|fetch|lookup|query|find|describe|retrieve|check)(?:[._-]|[A-Z]|$)/u.test(
                  x.name,
                ));
            const fingerprint = createHash('sha256')
              .update(JSON.stringify([x.name, x.description, x.inputSchema, x.outputSchema, x.annotations]))
              .digest('hex');
            return {
              name: x.name,
              inputs,
              readable: readable && x.annotations?.destructiveHint !== true,
              writable: x.annotations?.readOnlyHint === false && x.annotations?.destructiveHint === false,
              fingerprint,
              truncated,
            };
          })
      : undefined;
    const sensitive = secret
      ? [
          secret,
          ...(profile.auth === 'basic'
            ? [Buffer.from(secret, 'base64').toString('utf8').split(':').slice(1).join(':')]
            : []),
        ]
      : [];
    const echo = (value: string) => sensitive.some((part) => part && value.includes(part));
    if (echo(JSON.stringify([tools, discovered]))) throw new Error('Unexpected echo');
    if (manual && !manual.tool) return { tools, discovered, reading: '' };
    const selected = discovered?.find((d) => d.name === manual?.tool && d.name === profile.tool);
    if (
      manual &&
      (!selected ||
        (approvedWrite
          ? !selected.writable || selected.fingerprint !== approvedWrite.fingerprint
          : !selected.readable) ||
        (manual.fingerprint && manual.fingerprint !== selected.fingerprint))
    )
      throw Error('Tool unavailable');
    if (!tools.includes(profile.tool)) throw new Error('Missing tool');
    const weather = profile.id === 'open-meteo';
    const args = weather
      ? {
          latitude: location.latitude,
          longitude: location.longitude,
          current_weather: true,
          temperature_unit: 'celsius',
          wind_speed_unit: 'kmh',
          forecast_days: 1,
          timezone: 'auto',
        }
      : manual?.parameters
        ? JSON.parse(manual.parameters)
        : {};
    const contract = result.tools.find((t) => t.name === profile.tool);
    if (manual && contract) validate(contract.inputSchema, args);
    if (approvedWrite && !(await approvedWrite.valid())) throw Error('Approval unavailable');
    const value = await client.callTool({ name: profile.tool, arguments: args }, undefined, { signal, timeout: 8000 });
    if (value.isError || echo(JSON.stringify(value))) throw Error('Invalid tool response');
    if (contract?.outputSchema) validate(contract.outputSchema, value.structuredContent);
    const blocks = z
      .array(z.object({ type: z.string(), text: z.string().optional(), uri: z.string().optional() }))
      .parse(value.content);
    const parts = blocks.flatMap((block) =>
      block.type === 'text' && block.text
        ? [block.text]
        : block.type === 'resource_link' && block.uri?.startsWith('https://')
          ? [block.uri]
          : [],
    );
    if (value.structuredContent !== undefined) parts.unshift(JSON.stringify(value.structuredContent));
    const first = [...new Set(parts)].join('\n').replaceAll('\0', '').trim();
    if (!first) throw Error('Empty reading');
    const reading = weather
      ? JSON.stringify({
          ...current.parse(JSON.parse(first)),
          current_weather_units: { temperature: '°C', windspeed: 'km/h', winddirection: '°' },
        })
      : first.length > 1250
        ? first.slice(0, 1249).replace(/\p{Cs}/gu, '') + '…'
        : first;
    return { tools, reading, discovered };
  } finally {
    local.abort();
    await client.close().catch(() => undefined);
  }
}
