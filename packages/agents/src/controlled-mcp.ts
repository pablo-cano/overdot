import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { controlledToolSchema, controlledTools, toolArgumentsSchema, toolOutputSchema, type ControlledTool, type ToolArguments, type ToolOutput } from '@overdot/core';

export const referenceValues = { ALPHA: 17, BETA: 29 } as const;
const serverIdentity = { name: 'overdot-reference', version: '1.0.0' };

async function throughMcp<T>(signal: AbortSignal, authorized: ControlledTool | undefined, request: (client: Client, timeout: { signal: AbortSignal; timeout: number }) => Promise<T>) {
  signal.throwIfAborted();
  const server = new McpServer(serverIdentity);
  for (const name of controlledTools) {
    server.registerTool(name, { inputSchema: toolArgumentsSchema, outputSchema: toolOutputSchema }, async ({ code }) => {
      if (name !== authorized) return { isError: true, content: [{ type: 'text', text: 'Tool not authorized for this connection.' }] };
      const output = { code, reference: name === 'read_catalog' ? referenceValues[code] : null };
      return { structuredContent: output, content: [{ type: 'text', text: JSON.stringify(output) }] };
    });
  }
  const client = new Client({ name: 'overdot-worker', version: '1.0.0' });
  const [initiator, responder] = InMemoryTransport.createLinkedPair();
  const timeout = { signal, timeout: 2000 };
  try {
    await server.connect(responder);
    await client.connect(initiator, timeout);
    if (client.getServerVersion()?.name !== serverIdentity.name) throw new Error('Unrecognized MCP server.');
    return await request(client, timeout);
  } finally { await Promise.allSettled([client.close(), server.close()]); }
}

export function discoverControlledTools(signal: AbortSignal) {
  return throughMcp(signal, undefined, async (client, timeout) => {
    const { tools, nextCursor } = await client.listTools(undefined, timeout);
    const names = tools.map(({ name }) => controlledToolSchema.parse(name));
    if (nextCursor || names.length !== controlledTools.length || !controlledTools.every((tool) => names.includes(tool))) throw new Error('Unexpected MCP catalog.');
    return tools;
  });
}

export function invokeControlledTool(name: ControlledTool, parameters: ToolArguments, signal: AbortSignal): Promise<ToolOutput> {
  const input = toolArgumentsSchema.parse(parameters);
  return throughMcp(signal, name, async (client, timeout) => {
    const result = await client.callTool({ name, arguments: input }, undefined, timeout);
    if (result.isError) throw new Error('MCP tool failed.');
    return toolOutputSchema.parse(result.structuredContent);
  });
}