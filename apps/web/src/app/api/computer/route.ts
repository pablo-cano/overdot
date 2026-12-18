import { createHash } from 'node:crypto';
import { connect } from 'node:net';
import { z } from 'zod';
import { apiError, json, withMutation } from '@/server/http';

const name = z.string().regex(/^[a-z][a-z0-9_-]{0,30}$/u);
const schema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('list'), name }),
  z.strictObject({
    action: z.literal('call'),
    name,
    tool: z.string().regex(/^[a-zA-Z0-9_.-]{1,80}$/u),
    args: z.record(z.string(), z.unknown()),
    confirm: z.literal(true),
  }),
]);
export function POST(request: Request) {
  return withMutation(request, schema, async (_, owner, form, access) => {
    const socket = process.env.OVERDOT_COMPUTER_SOCKET;
    if (!socket || access.actorId !== owner) return apiError('forbidden');
    const client = connect(socket);
    client.setTimeout(15000, () => client.destroy(Error('Timeout')));
    try {
      const scope = createHash('sha256').update(owner).digest('hex');
      client.write(JSON.stringify({ ...form, scope }) + '\n');
      client.setEncoding('utf8');
      let data = '';
      for await (const chunk of client) {
        data += chunk;
        if (data.length > 100000) throw Error();
      }
      const result = JSON.parse(data);
      return typeof result?.text === 'string' || Array.isArray(result?.tools) ? json(result) : apiError('invalid');
    } catch {
      return apiError('busy');
    } finally {
      client.destroy();
    }
  });
}
