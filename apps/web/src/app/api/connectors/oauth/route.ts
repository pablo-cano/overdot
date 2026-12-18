import { createHmac, randomBytes, createHash } from 'node:crypto';
import { z } from 'zod';
import { manualServer } from '@overdot/core';
import { webConfig, oauthClient } from '@overdot/core/config';
import { connectorRepository, loginState, publicClient } from '@overdot/db/workspace';
import { apiError, withMutation, withWorkspace, json } from '@/server/http';
import { getDatabase } from '@/server/context';

const start = z.strictObject({
  name: z.string().trim().min(1).max(60),
  server: manualServer,
  replace: z.strictObject({ id: z.uuid(), revision: z.int().positive() }).optional(),
});
const digest = (data: string) => createHash('sha256').update(data).digest('base64url');
function verifier(state: string, login: string) {
  return createHmac('sha256', webConfig().secret)
    .update('mcp:' + login + ':' + state)
    .digest('base64url');
}
const redirect = () => webConfig().origin + '/api/connectors/oauth';
export function POST(request: Request) {
  return withMutation(request, start, async (_, owner, form, scope, login) => {
    try {
      const resource = form.server.url;
      const id = await publicClient(getDatabase(), resource, redirect());
      const { config, client, fingerprint, dynamic } = await oauthClient(resource, { id, redirect: redirect() });
      if (
        dynamic &&
        !id &&
        (await publicClient(getDatabase(), resource, redirect(), client.clientId)) !== client.clientId
      )
        return apiError('busy');
      const state = randomBytes(32).toString('base64url');
      const key = verifier(state, login);
      if (
        !(await loginState(getDatabase(), owner, scope.actorId, digest(key), {
          form,
          fingerprint,
          id: dynamic ? client.clientId : undefined,
        }))
      )
        return apiError('forbidden');
      const url = new URL(config.authorization_endpoint);
      url.search = new URLSearchParams({
        response_type: 'code',
        client_id: client.clientId,
        redirect_uri: redirect(),
        resource,
        scope: client.scopes.join(' '),
        state,
        code_challenge: digest(key),
        code_challenge_method: 'S256',
      }).toString();
      return json({ url: url.href });
    } catch {
      return apiError('invalid');
    }
  });
}
export function GET(request: Request) {
  return withWorkspace(request, async (_, owner, scope, login) => {
    const params = new URL(request.url).searchParams;
    const state = params.get('state'),
      code = params.get('code');
    if (!state || !code || code.length > 4096 || !/^[-_a-zA-Z0-9]{43}$/u.test(state)) return apiError('invalid');
    try {
      const key = verifier(state, login);
      const saved = z
        .object({ form: start, fingerprint: z.string(), id: z.string().optional() })
        .parse(await loginState(getDatabase(), owner, scope.actorId, digest(key)));
      const { name, server, replace } = saved.form;
      const oauth = await oauthClient(server.url, { id: saved.id });
      if (
        oauth.fingerprint !== saved.fingerprint ||
        ((oauth.config.authorization_response_iss_parameter_supported || params.has('iss')) &&
          params.get('iss') !== oauth.config.issuer)
      )
        return apiError('forbidden');
      const tokens = await oauth.tokens({
        grant_type: 'authorization_code',
        code,
        code_verifier: key,
        redirect_uri: redirect(),
      });
      const result = await connectorRepository(getDatabase(), owner).change(
        scope.actorId,
        {
          action: 'connect',
          name,
          replace,
          server: { ...server, auth: 'bearer' },
          credential: Buffer.from(JSON.stringify(tokens)).toString('base64url'),
        },
        true,
      );
      if (typeof result === 'string') return apiError(result);
      return new Response(null, {
        status: 303,
        headers: {
          location: webConfig().origin + '/workspace/integrations',
          'referrer-policy': 'no-referrer',
          'cache-control': 'no-store',
        },
      });
    } catch {
      return apiError('forbidden');
    }
  });
}
