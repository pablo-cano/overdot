import { z } from 'zod';
import { recipeSchema, blueprintExport } from '@overdot/core';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
const identifier = z.string().regex(/^[a-z][a-z0-9_]{1,39}$/);
const fixture = z.strictObject({ input: z.string().min(1).max(200), output: z.string().max(800) });
const tool = z.strictObject({ name: identifier, fixtures: z.array(fixture).min(1).max(20) });
const header = z.strictObject({
  schema: z.literal(1),
  api: z.literal('v1'),
  name: identifier,
  version: z.string().regex(/^\d{1,5}\.\d{1,5}\.\d{1,5}$/),
});
export const manifest = header
  .extend({
    permissions: z
      .array(z.enum(['store:review', 'connection:review', 'blueprint:review', 'local:simulate']))
      .min(1)
      .max(3),
    recipe: recipeSchema.optional(),
    blueprint: blueprintExport.optional(),
    tool: tool.optional(),
  })
  .refine((m) => {
    const expected = [
      ...(m.recipe
        ? ['local', 'mcp', 'reference'].includes(m.recipe.kind)
          ? ['connection:review']
          : ['store:review']
        : []),
      ...(m.blueprint ? ['blueprint:review'] : []),
      ...(m.tool ? ['local:simulate'] : []),
    ];
    return m.permissions.length === expected.length && expected.every((p) => m.permissions.some((k) => k === p));
  });
export type Extension = z.infer<typeof manifest>;
export function scaffold(name: string): Extension {
  return manifest.parse({
    schema: 1,
    api: 'v1',
    version: '1.0.0',
    name,
    permissions: ['store:review', 'local:simulate'],
    recipe: {
      kind: 'pack',
      appearance: null,
      name,
      description: 'Check a short invoice',
      instructions: 'Report only values in the supplied text.',
      skills: [
        { name: 'Invoice review', instructions: 'Compare the total to the subtotal. Flag conflicts for review.' },
      ],
    },
    tool: { name: 'lookup_total', fixtures: [{ input: 'example', output: '1090 EUR' }] },
  });
}
export function packageFiles(data: unknown) {
  const spec = manifest.parse(data);
  return {
    'extension.json': spec,
    ...(spec.recipe && { 'store.json': spec.recipe }),
    ...(spec.blueprint && { 'blueprint.json': spec.blueprint }),
  };
}
export function simulate(spec: Extension, input: string) {
  const result = manifest.parse(spec).tool?.fixtures.find((x) => x.input === input);
  if (!result) throw new Error('No matching fixture');
  return result.output;
}
export async function serve(spec: Extension, handle?: (input: string) => Promise<string>) {
  const data = manifest.parse(spec);
  if (!data.tool) throw new Error('Missing tool');
  const server = new McpServer({ name: data.name, version: data.version });
  server.registerTool(
    data.tool.name,
    { inputSchema: { input: fixture.shape.input }, outputSchema: { output: fixture.shape.output } },
    async ({ input }) => {
      const output = fixture.shape.output.parse(handle ? await handle(input) : simulate(data, input));
      return { structuredContent: { output }, content: [{ type: 'text' as const, text: output }] };
    },
  );
  await server.connect(new StdioServerTransport());
}
