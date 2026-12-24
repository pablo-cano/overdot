import {
  type AgentRuntime,
  type RunInput,
  ProviderFailure,
  adapterRuntime,
  deterministicRuntime,
  openAIRuntime,
} from '@overdot/agents';
import {
  permitsModel,
  limits,
  type AgentModel,
  type OpenAIModel,
  type TaskFailure,
  type ToolOutput,
} from '@overdot/core';
import { allowedOpenAIModels } from '@overdot/core/config';
import { generationCredential } from './provider-credentials';

export class ExecutionFailure extends Error {
  readonly code: TaskFailure;

  constructor(code: TaskFailure) {
    super(code);
    this.code = code;
  }
}

export const workerApiKey = () => generationCredential('openai');

type RuntimeIdentity = AgentModel & { id: string; ownerId: string; number?: number };
export type RuntimeResolver = (run: RuntimeIdentity) => AgentRuntime | Promise<AgentRuntime>;

export function runtimeFor(
  run: RuntimeIdentity,
  models: readonly OpenAIModel[] = allowedOpenAIModels(run.ownerId),
): AgentRuntime {
  if (run.provider === 'deterministic') return deterministicRuntime;
  if (!run.model || !permitsModel(run, models)) throw new ExecutionFailure('model_unavailable');
  const apiKey = generationCredential(run.provider);
  if (!apiKey) throw new ExecutionFailure('provider_authentication');
  const options = {
    model: run.model,
    reasoningEffort: run.reasoningEffort,
    apiKey,
    onUsage: (usage: { requests: number }) =>
      console.info(
        JSON.stringify({
          event: run.provider === 'openai' ? 'openai_usage' : 'provider_usage',
          provider: run.provider,
          runId: run.id,
          attempt: run.number,
          model: run.model,
          ...usage,
        }),
      ),
  };
  return run.provider === 'openai'
    ? openAIRuntime(options)
    : adapterRuntime({ ...options, provider: run.provider });
}

export function failureCode(error: unknown): TaskFailure {
  return error instanceof ExecutionFailure || error instanceof ProviderFailure ? error.code : 'execution_error';
}

export function resilientRuntime(
  identity: RuntimeIdentity & {
    secondaryModel?: string | null;
    secondaryProvider?: AgentModel['provider'] | null;
  },
  resolve: RuntimeResolver,
  commit: (model: string) => Promise<boolean>,
): AgentRuntime {
  return async function* (input, signal) {
    let started = false,
      requests = 0;
    function track<T extends unknown[], R>(call?: (...args: T) => R) {
      return call && ((...args: T) => {
        started = true;
        return call(...args);
      });
    }
    const tracked = {
      ...input,
      readCatalog: track(input.readCatalog),
      proposeReview: track(input.proposeReview),
      readConnection: track(input.readConnection),
      searchWeb: track(input.searchWeb),
      suggestLesson: track(input.suggestLesson),
      admitWordCount: track(input.admitWordCount),
      document: input.document && { ...input.document, create: track(input.document.create)! },
      collaboration: input.collaboration && { ...input.collaboration, delegate: track(input.collaboration.delegate)!, wait: track(input.collaboration.wait)! },
      reserveRequest: async () => {
        requests++;
        return input.reserveRequest ? input.reserveRequest() : true;
      },
    };
    try {
      const primary = await resolve(identity);
      for await (const event of primary(tracked, signal)) {
        started = true;
        yield event;
      }
    } catch (error) {
      const model = identity.secondaryModel;
      const code = failureCode(error);
      if (
        started ||
        signal.aborted ||
        !model ||
        requests > 1 ||
        !(
          code === 'provider_rate_limit' ||
          ((code === 'model_unavailable' || code === 'provider_authentication') && !requests)
        )
      )
        throw error;
      const next = await resolve({
        ...identity,
        model,
        ...(identity.secondaryProvider && { provider: identity.secondaryProvider, reasoningEffort: null }),
      });
      signal.throwIfAborted();
      if (!(await commit(model))) throw error;
      yield* next(input, signal);
    }
  };
}

type Progress = { reply: string; wordCount: number | null; catalogResult?: ToolOutput };

export async function collectAgentResult(
  runtime: AgentRuntime,
  input: RunInput,
  signal: AbortSignal,
  save: (progress: Progress) => Promise<boolean>,
) {
  let reply = '';
  let wordCount: number | null = null;
  let catalogResult: ToolOutput | undefined;
  const progress = (): Progress => ({ reply, wordCount, ...(catalogResult && { catalogResult }) });
  let lastWrite = 0;
  for await (const event of runtime(input, signal)) {
    signal.throwIfAborted();
    if (event.type === 'text') reply += event.delta.replaceAll('\0', '');
    else if (event.type === 'wordCount') wordCount = event.words;
    else catalogResult = event.result;
    if (reply.length > limits.reply) throw new ExecutionFailure('output_limit');
    if (event.type !== 'text' || Date.now() - lastWrite >= 100) {
      if (!(await save(progress()))) throw new ExecutionFailure('interrupted');
      lastWrite = Date.now();
    }
  }
  signal.throwIfAborted();
  if (!reply.trim()) throw new ExecutionFailure('empty_output');
  return progress();
}
