import { z } from 'zod';
import { createHash } from 'node:crypto';

const https = z.url({ protocol: /^https$/u }).refine((value) => {
  const url = new URL(value);
  return !url.username && !url.password && !url.port && !url.hash && !url.search;
});
const registration = z.strictObject({
  resource: https,
  issuer: https,
  clientId: z.string().min(1).max(255),
  scopes: z.array(z.string().regex(/^[\w.:\-]+$/u)).max(20),
});
const publicId = z.string().regex(/^[!-~]{1,255}$/u);
const credentials = z.object({
  publicId: publicId.optional(),
  access: z.string().regex(/^[!-~]{1,2048}$/u),
  refresh: z
    .string()
    .regex(/^[!-~]{1,2048}$/u)
    .optional(),
  expires: z.number(),
  fingerprint: z.string(),
});
const metadata = z.object({
  registration_endpoint: https.optional(),
  token_endpoint_auth_methods_supported: z.array(z.string()).optional(),
  issuer: https,
  authorization_endpoint: https,
  token_endpoint: https,
  code_challenge_methods_supported: z.array(z.string()),
  authorization_response_iss_parameter_supported: z.boolean().optional(),
});

async function exchange(url: string, params?: URLSearchParams | string) {
  const res = await fetch(url, {
    method: params ? 'POST' : 'GET',
    body: params,
    headers: {
      accept: 'application/json',
      ...(typeof params === 'string' ? { 'content-type': 'application/json' } : {}),
    },
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok || !res.body) throw Error('MCP authentication');
  const reader = res.body.getReader();
  let raw = '';
  for (const decoder = new TextDecoder(); ;) {
    const { done, value } = await reader.read();
    if (done) break;
    raw += decoder.decode(value, { stream: true });
    if (raw.length > 64000) {
      await reader.cancel();
      throw Error('MCP authentication');
    }
  }
  return JSON.parse(raw) as unknown;
}
export async function oauthClient(resource: string, dynamic?: { id?: string; redirect?: string }) {
  const clients = z
    .array(registration)
    .max(32)
    .parse(JSON.parse(process.env.OVERDOT_MCP_OAUTH_CLIENTS ?? '[]'));
  const manual = clients.find((c) => c.resource === resource);
  const scopes =
    resource === 'https://mcp.linear.app/mcp'
      ? ['read', ...(process.env.OVERDOT_MCP_WRITES === '1' ? ['write'] : [])]
      : resource === 'https://mcp.notion.com/mcp'
        ? ['default']
        : undefined;
  const client =
    manual ??
    (scopes && process.env.OVERDOT_MCP_CATALOG === '1'
      ? { resource, issuer: new URL(resource).origin, scopes, clientId: dynamic?.id ? publicId.parse(dynamic.id) : '' }
      : undefined);
  if (!client) throw Error('MCP authentication');
  const url = new URL(resource);
  const protectedResource = z
    .object({ resource: https, authorization_servers: z.array(https) })
    .parse(
      await exchange(url.origin + '/.well-known/oauth-protected-resource' + (url.pathname === '/' ? '' : url.pathname)),
    );
  if (protectedResource.resource !== resource || !protectedResource.authorization_servers.includes(client.issuer))
    throw Error('MCP authentication');
  const issuer = new URL(client.issuer);
  const config = metadata.parse(
    await exchange(
      issuer.origin + '/.well-known/oauth-authorization-server' + (issuer.pathname === '/' ? '' : issuer.pathname),
    ),
  );
  if (
    config.issuer !== client.issuer ||
    !config.code_challenge_methods_supported.includes('S256') ||
    [config.authorization_endpoint, config.token_endpoint].some(
      (endpoint) => new URL(endpoint).origin !== issuer.origin,
    )
  )
    throw Error('MCP authentication');
  if (!client.clientId) {
    if (
      !dynamic?.redirect ||
      config.registration_endpoint !== issuer.origin + '/register' ||
      !config.token_endpoint_auth_methods_supported?.includes('none')
    )
      throw Error('MCP registration');
    const registered = z
      .object({
        client_id: publicId,
        token_endpoint_auth_method: z.literal('none').optional(),
        client_secret: z.never().optional(),
      })
      .parse(
        await exchange(
          config.registration_endpoint,
          JSON.stringify({
            client_name: 'Overdot Studio',
            redirect_uris: [dynamic.redirect],
            response_types: ['code'],
            grant_types: ['authorization_code', 'refresh_token'],
            token_endpoint_auth_method: 'none',
            scope: client.scopes.join(' '),
          }),
        ),
      );
    client.clientId = registered.client_id;
  }
  const fingerprint = createHash('sha256')
    .update(JSON.stringify([client, config]))
    .digest('hex');
  async function tokens(params: Record<string, string>, oldRefresh?: string) {
    const result = z
      .object({
        access_token: z.string(),
        refresh_token: z.string().optional(),
        token_type: z.string().regex(/^bearer$/iu),
        expires_in: z.number().int().positive().optional(),
        scope: z.string().optional(),
      })
      .parse(
        await exchange(
          config.token_endpoint,
          new URLSearchParams({ ...params, client_id: client!.clientId, resource }),
        ),
      );
    if (result.scope?.split(' ').some((s) => !client!.scopes.includes(s))) throw Error('MCP authentication');
    return credentials.parse({
      publicId: manual ? undefined : client!.clientId,
      access: result.access_token,
      refresh: result.refresh_token ?? oldRefresh,
      expires: Date.now() + 1000 * (result.expires_in ?? 3600),
      fingerprint,
    });
  }
  return { config, client, tokens, fingerprint, dynamic: !manual };
}
export async function validToken(resource: string, secret: string, save: (token: string) => Promise<void>) {
  const token = credentials.parse(JSON.parse(Buffer.from(secret, 'base64url').toString()));
  if (token.expires > Date.now() + 30000) return token.access;
  if (!token.refresh) throw Error('MCP authentication');
  const oauth = await oauthClient(resource, { id: token.publicId });
  if (oauth.fingerprint !== token.fingerprint) throw Error('MCP authentication');
  const next = await oauth.tokens({ grant_type: 'refresh_token', refresh_token: token.refresh }, token.refresh);
  await save(Buffer.from(JSON.stringify(next)).toString('base64url'));
  return next.access;
}
