import type { Locale } from './locales';
import { runtimeText } from './runtime-text';
import { z } from 'zod';
import { agentAppearanceSchema } from './appearance';
import { skillDefinitionSchema } from './skills';

const text = (size: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(size)
    .refine((v) => !v.includes('\0'));
const revision = z.int().positive().max(2147483647);
export const teamSchema = z
  .strictObject({
    expectedRevision: z.int().nonnegative(),
    members: z
      .array(z.strictObject({ agentId: z.uuid(), responsibility: text(120), coordinator: z.boolean() }))
      .max(32),
  })
  .refine(
    ({ members }) =>
      new Set(members.map((m) => m.agentId)).size === members.length &&
      members.filter((m) => m.coordinator).length <= 1,
  );
export type TeamMember = z.infer<typeof teamSchema>['members'][number];
export const connectorConfig = z.strictObject({
  name: text(60),
  profile: z.string().regex(/^[a-z0-9-]{1,48}$/u),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});
const toolName = z.string().regex(/^[a-zA-Z0-9_.-]{1,80}$/u);
export const manualServer = z.strictObject({
  url: z
    .url({ protocol: /^https$/u })
    .max(1024)
    .refine((raw) => {
      if (!URL.canParse(raw)) return false;
      const u = new URL(raw);
      return (
        /^https:\/\//iu.test(raw) &&
        !u.username &&
        !u.password &&
        !u.port &&
        !/[?#\\\s]/u.test(raw) &&
        /^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/iu.test(u.hostname) &&
        !/(^|\.)(local|localhost|internal|home|lan|arpa|onion)$/iu.test(u.hostname)
      );
    }),
  transport: z.enum(['http', 'sse']),
  auth: z.enum(['none', 'bearer', 'basic', 'header']),
  header: z
    .string()
    .regex(/^(?:x-[a-z0-9-]+|[a-z0-9-]*(?:api[-_]?key|token|secret)[a-z0-9_-]*)$/iu)
    .max(64)
    .refine((v) => !/^x-(?:forwarded|original|real-ip|rewrite|http|method|host|proxy)/iu.test(v)),
});
export type ManualServer = z.infer<typeof manualServer>;
export const mcpParameters = z
  .string()
  .max(2048)
  .refine((raw) => {
    try {
      const args = JSON.parse(raw);
      return (
        args !== null &&
        typeof args === 'object' &&
        !Array.isArray(args) &&
        !/"(?:__proto__|prototype|constructor|password|authorization|access_token|api[_-]?key)"\s*:/iu.test(
          JSON.stringify(args),
        )
      );
    } catch {
      return false;
    }
  });
export type DiscoveredTool = {
  name: string;
  inputs: string;
  readable: boolean;
  fingerprint?: string;
  writable?: boolean;
  truncated?: boolean;
};
export const periodChoice = z.enum(['configured', 'current_month', 'previous_month', 'previous_week', 'today']);
export type PeriodChoice = z.infer<typeof periodChoice>;
export function periodFields(parameters: string) {
  const obj = JSON.parse(mcpParameters.parse(parameters)) as Record<string, unknown>;
  return [
    ['from', 'to'],
    ['startDate', 'endDate'],
    ['start_date', 'end_date'],
    ['since', 'until'],
  ].find((keys) => keys.every((key) => typeof obj[key] === 'string' && z.iso.date().safeParse(obj[key]).success));
}
export function rangeParameters(parameters: string, period: PeriodChoice, now = new Date()) {
  if (period === 'configured') return parameters;
  const keys = periodFields(parameters);
  if (!keys || !periodChoice.safeParse(period).success) throw Error('Unsupported range');
  const [start, end] = keys;
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const last = new Date(date);
  if (period === 'previous_month') {
    last.setUTCDate(0);
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() - 1);
  } else if (period === 'current_month') date.setUTCDate(1);
  else if (period === 'previous_week') {
    date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7) - 7);
    last.setTime(date.getTime() + 6 * 86400000);
  }
  return mcpParameters.parse(
    JSON.stringify({
      ...JSON.parse(parameters),
      [start!]: date.toISOString().slice(0, 10),
      [end!]: last.toISOString().slice(0, 10),
    }),
  );
}
export const apiRead = z.strictObject({
  url: manualServer.shape.url,
  tool: toolName,
  query: z
    .record(
      z
        .string()
        .regex(/^[A-Za-z][A-Za-z0-9_-]{0,40}$/u)
        .refine((k) => !/(?:key|token|password|secret|signature|authorization)/iu.test(k)),
      text(180),
    )
    .refine((v) => Object.keys(v).length <= 12),
});
export function apiOperations(raw: string) {
  const definition = z.object({
    openapi: z.string().startsWith('3.'),
    servers: z.array(z.object({ url: z.string() })).min(1),
    paths: z.record(z.string(), z.unknown()),
  });
  try {
    const doc = definition.parse(JSON.parse(raw));
    const base = doc.servers[0]!.url.replace(/\/$/u, '');
    if (!manualServer.shape.url.safeParse(base).success) return [];
    return Object.entries(doc.paths)
      .flatMap(([path, op]) => {
        const get = z.object({ get: z.object({ operationId: z.string().optional() }) }).safeParse(op);
        if (!get.success || !/^\/(?!\/)[\w./{}~-]*$/u.test(path) || path.includes('..')) return [];
        const tool = (get.data.get.operationId || 'get' + path).replace(/[^\w.-]/gu, '_').slice(0, 80);
        return [{ tool, url: base + path }];
      })
      .slice(0, 64);
  } catch {
    return [];
  }
}
export const connectorAction = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('api'),
    name: text(60),
    operation: apiRead,
    credential: z
      .string()
      .regex(/^[!-~]{1,4096}$/u)
      .optional(),
  }),
  z.strictObject({
    action: z.literal('connect'),
    name: text(60),
    server: manualServer,
    credential: z
      .string()
      .regex(/^[!-~]{1,4096}$/u)
      .optional(),
    replace: z.strictObject({ id: z.uuid(), revision }).optional(),
  }),
  z.strictObject({
    action: z.literal('probe'),
    id: z.uuid(),
    revision,
    tool: toolName,
    dynamic: z.boolean().optional(),
    parameters: mcpParameters,
  }),
  z.strictObject({ action: z.literal('create'), config: connectorConfig }),
  z.strictObject({
    action: z.literal('update'),
    id: z.uuid(),
    revision,
    config: connectorConfig,
    enabled: z.boolean(),
    agentId: z.uuid().nullable(),
  }),
  z.strictObject({ action: z.literal('test'), id: z.uuid(), revision }),
  z.strictObject({ action: z.literal('remove'), id: z.uuid(), revision }),
  z.strictObject({
    action: z.literal('analyze'),
    objective: text(800).optional(),
    id: z.uuid(),
    revision,
    requestId: z.uuid(),
  }),
]);
export const effectAction = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('stage'),
    id: z.uuid(),
    connector: z.uuid(),
    revision,
    tool: toolName,
    parameters: mcpParameters,
  }),
  z.strictObject({ action: z.enum(['approve', 'dismiss', 'view', 'reconcile']), id: z.uuid() }),
  z.strictObject({ action: z.literal('latest'), connector: z.uuid() }),
]);
export type EffectAction = z.infer<typeof effectAction>;
export const effectSnapshot = z
  .object({
    id: z.uuid(),
    connector: z.uuid(),
    revision: z.int(),
    tool: z.string(),
    parameters: z.string(),
    reconciled: z.boolean().optional(),
    state: z.enum(['review', 'approved', 'running', 'done', 'uncertain', 'cancelled']),
    reading: z.string().nullable(),
  })
  .nullable();
export type ConnectorAction = z.infer<typeof connectorAction>;
export type Connector = z.infer<typeof connectorConfig> & {
  id: string;
  revision: number;
  enabled: boolean;
  agentId: string | null;
  tools: string[];
  manual:
    | (ManualServer & {
        rest?: boolean;
        tool?: string;
        parameters?: string;
        fingerprint?: string;
        dynamic?: boolean;
        oauth?: boolean;
      })
    | null;
  discovered: DiscoveredTool[];
  state: 'idle' | 'pending' | 'testing' | 'ready' | 'failed';
  reading: string | null;
  failure: string | null;
  testedAt: string | null;
};
export type ConnectorProfile = {
  id: string;
  url: string;
  transport: 'http' | 'sse';
  auth: 'none' | 'bearer' | 'header';
  tool: string;
};
export const referenceServers = {
  'microsoft-learn': 'https://learn.microsoft.com/api/mcp',
  'cloudflare-docs': 'https://docs.mcp.cloudflare.com/mcp',
  'openai-docs': 'https://developers.openai.com/mcp',
} as const;

const agentTemplate = z.strictObject({
  name: text(60),
  description: z.string().trim().max(300).refine(v => !v.includes('\0')),
  instructions: z.string().trim().max(3000).refine(v => !v.includes('\0')),
  appearance: agentAppearanceSchema.nullable(),
});
export const recipeSchema = z.discriminatedUnion('kind', [
  agentTemplate.extend({ kind: z.literal('agent') }),
  agentTemplate.extend({
    kind: z.literal('pack'),
    instructions: text(3000),
    skills: z.array(skillDefinitionSchema).min(1).max(3)
      .refine(items => new Set(items.map(item => item.name.toLowerCase())).size === items.length),
  }),
  z.strictObject({ kind: z.literal('reference'), name: text(60), source: z.enum(['microsoft-learn', 'cloudflare-docs', 'openai-docs']) }),
  skillDefinitionSchema.extend({ kind: z.literal('skill') }),
  connectorConfig.extend({ kind: z.literal('mcp') }),
  z.strictObject({ kind: z.literal('local'), name: text(60) }),
]).refine(value => new TextEncoder().encode(JSON.stringify(value, null, 2)).length <= 24000);
export type Recipe = z.infer<typeof recipeSchema>;
export const storeAction = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('publish'),
    recipe: recipeSchema,
    previous: z.strictObject({ series: z.uuid(), revision }).optional(),
  }),
  z.strictObject({ action: z.literal('withdraw'), series: z.uuid(), revision }),
  z.strictObject({ action: z.literal('install'), series: z.uuid(), revision, requestId: z.uuid() }),
]);
export type StoreAction = z.infer<typeof storeAction>;
export type Release = {
  listing?: import('./marketplace').Listing;
  series: string;
  revision: number;
  recipe: Recipe;
  created: string | null;
  installed: number;
};
export function starterRecipes(locale: Locale): Release[] {
  const t = runtimeText[locale];
  const recipes: Recipe[] = [
    {
      kind: 'agent',
      name: t.operations,
      description: t.description,
      instructions: t.handover,
      appearance: null,
    },
    {
      kind: 'skill',
      name: t.reconcile,
      instructions: t.calculate,
    },
    { kind: 'reference', name: 'Microsoft Learn', source: 'microsoft-learn' },
  ];
  return recipes.map((recipe, i) => ({
    series: `54a2aa31-f41a-4476-919e-7340e3c8425${i}`,
    revision: 1,
    recipe,
    created: null,
    installed: 0,
  }));
}
