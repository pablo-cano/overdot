import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { codingProvider, type ModelUsage } from '@overdot/core';
import { allowedOpenAIModels } from '@overdot/core/config';
import { codingModelRequest, gatewayLimits, liveProbeCaps, scriptedCodingModel, type CodingGatewayDescriptor, type GatewayOutput } from '@overdot/core/coding';
import type { ClaimedTask, TaskQueue } from '@overdot/db/queue';
import { workerApiKey } from './runtime';

export const liveCodingEnabled = (taskId: string | undefined) => !!taskId && process.env.OVERDOT_ENABLE_LIVE_CODING === '1' && process.env.OVERDOT_LIVE_CODING_TASK_ID === taskId;
export const codingResponsesUrl = 'https://api.openai.com/v1/responses';

const pathProperty = { type: 'string', description: 'A relative file path in the workspace.' };
const positiveInteger = { type: 'integer', minimum: 1 };
const fields = {
  read: { properties: { path: pathProperty, offset: positiveInteger, limit: positiveInteger }, required: ['path'], description: 'Read text from a workspace file, optionally by line range.' },
  edit: { properties: { path: pathProperty, edits: { type: 'array', items: { type: 'object', additionalProperties: false, properties: { oldText: { type: 'string' }, newText: { type: 'string' } }, required: ['oldText', 'newText'] } } }, required: ['path', 'edits'], description: 'Replace exact uniquely matching text in a workspace file.' },
  write: { properties: { path: pathProperty, content: { type: 'string' } }, required: ['path', 'content'], description: 'Write a text file inside the workspace.' },
  bash: { properties: { command: { type: 'string', enum: ['node --test verification.test.mjs'] }, timeout: { type: 'integer', minimum: 1, maximum: 10 } }, required: ['command'], description: 'Run the one available repository test command.' },
} as const;

export function prepareCodingRequest(raw: unknown, grant: CodingGatewayDescriptor) {
  const parsed = codingModelRequest.safeParse(raw);
  if (!parsed.success || parsed.data.model !== grant.model || (parsed.data.reasoning && parsed.data.reasoning.effort !== grant.effort) ||
    (parsed.data.include && !grant.effort)) return null;
  if (Buffer.byteLength(JSON.stringify(parsed.data)) > gatewayLimits.inputBytes) return null;
  const { input, tools } = parsed.data;
  if (tools && new Set(tools.map(({ name }) => name)).size !== tools.length) return null;
  const operations = tools?.map(({ name }) => {
    const { properties, required, description } = fields[name];
    return { type: 'function', name, description, parameters: { type: 'object', properties, required, additionalProperties: false }, strict: false };
  });
  const value = { model: grant.model, input, tools: operations, stream: true, store: false, max_output_tokens: grant.outputTokens, parallel_tool_calls: false,
    ...(grant.effort && { reasoning: { effort: grant.effort }, ...(grant.effort !== 'none' && { include: ['reasoning.encrypted_content'] }) }),
  };
  const body = JSON.stringify(value);
  const bytes = Buffer.byteLength(body);
  return bytes <= gatewayLimits.inputBytes ? { body, reserved: bytes + 512 + grant.outputTokens } : null;
}

function fixtureEvents(sequence: number, recipe: CodingGatewayDescriptor['recipe']) {
  const normalize = recipe === 'normalization';
  const path = normalize ? 'normalize.mjs' : 'math.mjs';
  const steps = [
    ['read', { path }],
    ['edit', { path, edits: [normalize ? { oldText: 'return a.toLowerCase();', newText: 'return a.trim().toLowerCase();' } : { oldText: 'return a - b;', newText: 'return a + b;' }] }],
    ['bash', { command: 'node --test verification.test.mjs', timeout: 5 }],
  ] as const;
  const step = steps[sequence - 1];
  const id = `fixture_${sequence}`;
  const text = 'The isolated SDK fixture edited the module and ran the repository test. Review the candidate and the separate verification result.';
  const output = step ? { type: 'function_call', id: `fc_${id}`, call_id: `call_${id}`, name: step[0], arguments: JSON.stringify(step[1]), status: 'completed' }
    : { type: 'message', id: `msg_${id}`, role: 'assistant', status: 'completed', content: [{ type: 'output_text', text, annotations: [] }] };
  const admitted = step ? { ...output, status: 'in_progress', arguments: '' } : { ...output, status: 'in_progress', content: [] };
  const frames = [
    { type: 'response.created', response: { id: `resp_${id}` } },
    { type: 'response.output_item.added', output_index: 0, item: admitted },
    ...(step ? [{ type: 'response.function_call_arguments.delta', output_index: 0, delta: JSON.stringify(step[1]) }] : [{ type: 'response.output_text.delta', output_index: 0, delta: text }]),
    { type: 'response.output_item.done', output_index: 0, item: output },
    { type: 'response.completed', response: { id: `resp_${id}`, status: 'completed', output: [output], usage: { input_tokens: 110 + sequence, output_tokens: 26, total_tokens: 136 + sequence, input_tokens_details: { cached_tokens: 2 }, output_tokens_details: { reasoning_tokens: 0 } } } },
  ];
  return frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join('');
}

async function callFixture(sequence: number, body: string, signal: AbortSignal, recipe: CodingGatewayDescriptor['recipe']) {
  const server = createServer(async (req, res) => {
    try {
      req.setEncoding('utf8');
      let observed = '';
      for await (const chunk of req) {
        observed += chunk;
        if (Buffer.byteLength(observed) > gatewayLimits.inputBytes) { res.writeHead(413).end(); return; }
      }
      if (req.method !== 'POST' || req.url !== '/v1/responses' || observed !== body || req.headers.authorization || observed.includes('OVERDOT_UNTRUSTED_REPOSITORY_SENTINEL')) { res.writeHead(400).end(); return; }
      res.writeHead(200, { 'content-type': 'text/event-stream' }).end(fixtureEvents(sequence, recipe));
    } catch { res.destroy(); }
  });
  const close = () => { server.closeAllConnections(); server.close(); };
  try {
    await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    const { port } = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${port}/v1/responses`, { method: 'POST', redirect: 'error', body, headers: { 'content-type': 'application/json' }, signal });
    const events = await response.text();
    return new Response(events, { status: response.status, headers: { 'content-type': response.headers.get('content-type') ?? '' } });
  } finally { close(); }
}

const responseEvents = new Set(['response.created', 'response.output_item.added', 'response.output_item.done', 'response.output_text.delta', 'response.refusal.delta',
  'response.function_call_arguments.delta', 'response.function_call_arguments.done', 'response.reasoning_summary_text.delta', 'response.reasoning_summary_part.done']);

function relayEvent(line: string, key?: string): { frame?: object; terminal?: true; usage?: ModelUsage } {
  if (!line.startsWith('data:')) return {};
  const data = line.slice(5).trim();
  if (data === '[DONE]') return {};
  if (!data || (key && data.includes(key))) throw new Error('Rejected coding relay event.');
  const frame = JSON.parse(data);
  if (frame.type === 'error' || frame.type === 'response.failed') throw new Error('Upstream coding request failed.');
  if (frame.type === 'response.created') return { frame: { type: frame.type, response: { id: frame.response?.id } } };
  if (frame.type !== 'response.completed' && frame.type !== 'response.incomplete') return { frame: responseEvents.has(frame.type) ? frame : undefined };
  const { id, status, incomplete_details, usage, output } = frame.response ?? {};
  const terminal = { type: frame.type, response: { id, status, incomplete_details: { reason: incomplete_details?.reason }, usage, output: Array.isArray(output) ? output.filter((item) => item?.type === 'reasoning') : [] } };
  const safe = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
  return { frame: terminal, terminal: true, usage: usage && { inputTokens: safe(usage.input_tokens), outputTokens: safe(usage.output_tokens), cachedInputTokens: safe(usage.input_tokens_details?.cached_tokens), reasoningTokens: safe(usage.output_tokens_details?.reasoning_tokens) } };
}

export function gatewayDescriptor(claim: ClaimedTask, recipe?: CodingGatewayDescriptor['recipe']): CodingGatewayDescriptor | undefined {
  if (!claim.codingBudget || !codingProvider(claim.provider) || (claim.provider === 'openai' && !claim.model)) return undefined;
  return { ...claim.codingBudget, recipe, model: claim.model ?? scriptedCodingModel,
    effort: claim.provider === 'openai' && claim.model?.startsWith('gpt-5.4-') ? claim.reasoningEffort ?? 'none' : null };
}

export function createCodingGateway(queue: TaskQueue, claim: ClaimedTask, grant: CodingGatewayDescriptor, stop: AbortSignal) {
  const key = claim.provider === 'openai' ? workerApiKey() : undefined;
  let busy = false;
  let revoked = false;
  return async (sequence: number, raw: unknown, send: (frame: GatewayOutput) => void) => {
    const finish = (status: Extract<GatewayOutput, { type: 'model_end' }>['status']) => send({ type: 'model_end', sequence, status });
    const request = prepareCodingRequest(raw, grant);
    if (!request || busy || revoked || stop.aborted || (claim.provider === 'openai' && (!liveCodingEnabled(claim.id) || !key || grant.requests > liveProbeCaps.requests || grant.tokenBudget > liveProbeCaps.inputReservation || grant.outputTokens > liveProbeCaps.outputPerRequest))) { revoked = true; finish('denied'); return false; }
    busy = true;
    const signal = AbortSignal.any([stop, AbortSignal.timeout(claim.provider === 'openai' ? 23_000 : 17_000)]);
    let admitted = false;
    try {
      await delay(110, undefined, { signal });
      admitted = await queue.reserveCodingRequest(claim, sequence, grant.model, request.reserved, allowedOpenAIModels(claim.ownerId));
      if (!admitted) { revoked = true; finish('denied'); return false; }
      signal.throwIfAborted();
      const response = claim.provider === 'deterministic' ? await callFixture(sequence, request.body, signal, grant.recipe) : await fetch(codingResponsesUrl, {
        method: 'POST', redirect: 'error', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` }, body: request.body, signal,
      });
      if (!response.ok || !response.body || !response.headers.get('content-type')?.includes('text/event-stream')) {
        await response.body?.cancel();
        await queue.settleCodingRequest(claim, sequence, 'rejected');
        revoked = true;
        finish(response.status === 429 ? 'rate_limited' : 'unavailable');
        return false;
      }
      const decoder = new TextDecoder('utf-8', { fatal: true });
      let size = 0;
      let frame = '';
      let terminal = false;
      let usage: ModelUsage | undefined;
      for await (const chunk of response.body) {
        signal.throwIfAborted();
        size += chunk.length;
        if (size > gatewayLimits.responseBytes) throw new Error('Coding upstream frame ceiling exceeded.');
        frame += decoder.decode(chunk, { stream: true });
        let next = frame.indexOf('\n');
        while (next !== -1) {
          const parsed = relayEvent(frame.slice(0, next), key);
          frame = frame.slice(next + 1);
          if (parsed.frame) {
            if (terminal) throw new Error('Extra events after coding response.');
            send({ type: 'model_chunk', sequence, data: Buffer.from(`data: ${JSON.stringify(parsed.frame)}\n\n`).toString('base64') });
          }
          if (parsed.terminal) { terminal = true; usage = parsed.usage; }
          next = frame.indexOf('\n');
        }
      }
      if (!terminal || (frame + decoder.decode()).trim()) throw new Error('Coding upstream stream was incomplete.');
      await queue.settleCodingRequest(claim, sequence, 'reported', usage);
      if ((claim.provider === 'openai' && (usage?.inputTokens == null || usage.outputTokens == null)) || (usage?.outputTokens ?? 0) > grant.outputTokens || (usage?.inputTokens ?? 0) > request.reserved - grant.outputTokens) { revoked = true; finish('denied'); return false; }
      finish('complete');
      return true;
    } catch {
      revoked = true;
      if (admitted) await queue.settleCodingRequest(claim, sequence, 'uncertain').catch(() => undefined);
      finish('uncertain');
      return false;
    } finally { busy = false; }
  };
}
