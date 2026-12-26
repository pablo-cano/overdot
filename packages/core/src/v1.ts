import { parameterValues } from './blueprint';
import { z } from 'zod';
export const grants = [
  'agents:read',
  'projects:read',
  'tasks:write',
  'tasks:read',
  'tasks:cancel',
  'workflows:write',
  'workflows:read',
  'blueprints:read',
  'blueprints:run',
  'documents:write',
  'documents:read',
  'results:read',
  'events:read',
  'usage:read',
] as const;
export type Grant = (typeof grants)[number];
export const keyChange = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('issue'),
    label: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .regex(/^[\p{L}\p{N} _.-]+$/u),
    days: z.int().min(1).max(90),
    grants: z.array(z.enum(grants)).min(1).max(grants.length),
  }),
  z.strictObject({ action: z.enum(['rotate', 'revoke']), id: z.uuid() }),
]);
export type KeyChange = z.infer<typeof keyChange>;
const id = z.uuid(),
  plain = (max: number) =>
    z
      .string()
      .trim()
      .min(1)
      .max(max)
      .regex(/^[^\u0000]+$/);
const ref = z.strictObject({ id });
const page = z.strictObject({ after: id.optional() });
const continuation = { next: z.string().nullable() };
const named = z.strictObject({ id, name: z.string().nullable() });
const names = z.strictObject({ items: z.array(named), ...continuation });
const status = ref.extend({ state: z.string() });
const operation = <I extends z.ZodType, O extends z.ZodType>(
  path: string,
  scope: Grant | null,
  input: I,
  output: O,
  write = false,
) => ({ path, scope, input, output, write });
export const operations = {
  capabilities: operation(
    'capabilities',
    null,
    z.strictObject({}),
    z.strictObject({
      version: z.literal('v1'),
      application: z.string(),
      grants: z.array(z.enum(grants)),
      perMinute: z.number(),
    }),
  ),
  list_agents: operation('agents', 'agents:read', page, names),
  list_projects: operation('projects', 'projects:read', page, names),
  create_task: operation(
    'tasks',
    'tasks:write',
    z.strictObject({ agentId: id, objective: plain(4000), projectId: id.optional() }),
    ref,
    true,
  ),
  get_task: operation('tasks/{id}', 'tasks:read', ref, status),
  cancel_task: operation('tasks/{id}/cancel', 'tasks:cancel', ref, ref, true),
  get_task_result: operation(
    'results/{id}',
    'results:read',
    ref,
    status.extend({ result: z.string().nullable(), evidence: z.array(z.string()) }),
  ),
  events: operation(
    'events/{id}',
    'events:read',
    ref.extend({
      after: z
        .string()
        .regex(/^[0-9]{1,9}$/)
        .optional(),
    }),
    z.strictObject({
      items: z.array(z.strictObject({ id: z.number(), kind: z.string(), at: z.string() })),
      ...continuation,
    }),
  ),
  start_workflow: operation(
    'workflows',
    'workflows:write',
    z.strictObject({
      quorum: z.union([z.literal(1), z.literal(2)]).optional(),
      steps: z
        .array(z.strictObject({ agentId: id, prompt: plain(4000) }))
        .min(2)
        .max(8),
    }),
    ref,
    true,
  ),
  get_workflow_status: operation(
    'workflows/{id}',
    'workflows:read',
    ref,
    status.extend({ taskId: id, step: z.number(), revision: z.number() }),
  ),
  list_blueprints: operation(
    'blueprints',
    'blueprints:read',
    page,
    z.strictObject({
      items: z.array(named.extend({ revision: z.number(), steps: z.number() })),
      ...continuation,
    }),
  ),
  run_blueprint: operation(
    'blueprints/{id}/runs',
    'blueprints:run',
    ref.extend({
      quorum: z.union([z.literal(1), z.literal(2)]).optional(),
      revision: z.int().positive(),
      agents: z.array(id).min(2).max(8),
      input: plain(1000),
      values: parameterValues,
    }),
    ref,
    true,
  ),
  upload_document: operation(
    'documents',
    'documents:write',
    z.strictObject({ projectId: id, text: plain(6000) }),
    ref,
    true,
  ),
  get_document_evidence: operation(
    'documents/{id}',
    'documents:read',
    ref,
    ref.extend({ sha256: z.string(), text: z.string() }),
  ),
  get_usage: operation(
    'usage',
    'usage:read',
    z.strictObject({}),
    z.strictObject({
      requests: z.number(),
      tokens: z.number().nullable(),
      perMinute: z.number(),
      remaining: z.number(),
    }),
  ),
};
export type Operation = keyof typeof operations;
export type Input<K extends Operation> = z.infer<(typeof operations)[K]['input']>;
export type Output<K extends Operation> = z.infer<(typeof operations)[K]['output']>;

export const statusStream = z.object({
  id,
  state: z.string(),
  attempt: z.number().optional(),
  step: z.number().optional(),
  taskId: id.optional(),
  revision: z.number().optional(),
  quorum: z.number().optional(),
  votes: z.number().optional(),
  held: z.boolean().optional(),
  escalated: z.boolean().optional(),
});
export type StreamStatus = z.infer<typeof statusStream>;
export function openAPI() {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const [operationId, op] of Object.entries(operations)) {
    const path = '/api/v1/' + op.path;
    const schema = z.toJSONSchema(op.input) as { properties?: Record<string, unknown>; required?: string[] };
    const parameters: unknown[] = [];
    if (path.includes('{id}')) {
      parameters.push({ name: 'id', in: 'path', required: true, schema: schema.properties?.id });
      delete schema.properties?.id;
      schema.required = schema.required?.filter((k) => k !== 'id');
    }
    if (op.write)
      parameters.push({
        name: 'Idempotency-Key',
        in: 'header',
        required: true,
        schema: { type: 'string', format: 'uuid' },
      });
    else
      for (const [name, value] of Object.entries(schema.properties ?? {}))
        parameters.push({ name, in: 'query', schema: value });
    const streaming = ['get_task', 'get_workflow_status'].includes(operationId);
    if (streaming) parameters.push({ name: 'Last-Event-ID', in: 'header', schema: { type: 'string' } });
    (paths[path] ??= {})[op.write ? 'post' : 'get'] = {
      operationId,
      parameters,
      description: op.scope ?? 'Authenticated application',
      ...(op.write && { requestBody: { required: true, content: { 'application/json': { schema } } } }),
      responses: {
        200: {
          description: 'Success',
          headers: Object.fromEntries(
            ['X-RateLimit-Limit', 'X-RateLimit-Remaining', 'X-RateLimit-Reset'].map((k) => [
              k,
              { schema: { type: 'integer' } },
            ]),
          ),
          content: {
            'application/json': { schema: z.toJSONSchema(op.output) },
            ...(streaming && {
              'text/event-stream': {
                schema: {
                  type: 'string',
                  description: 'Status snapshots with an opaque ID and heartbeat comments',
                },
                'x-status-schema': z.toJSONSchema(statusStream),
              },
            }),
          },
        },
        429: { description: 'Quota exceeded', headers: { 'Retry-After': { schema: { type: 'integer' } } } },
        default: {
          description: 'Request failed',
          content: { 'application/json': { schema: z.toJSONSchema(z.object({ error: z.string() })) } },
        },
      },
    };
  }
  return {
    openapi: '3.1.0',
    info: { title: 'Overdot API', version: '1.0.0' },
    security: [{ bearer: [] }],
    components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } } },
    paths,
  };
}
