import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { createAnthropic, type AnthropicProviderOptions } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI, type GoogleGenerativeAIProviderOptions } from '@ai-sdk/google';
import { createXai, type XaiResponsesProviderOptions } from '@ai-sdk/xai';
import { aisdk } from '@openai/agents-extensions/ai-sdk';
import { curatedModel, type GenerationProvider, type ReasoningEffort } from '@overdot/core';

export type AdapterProvider = Exclude<GenerationProvider, 'openai'>;

export function adapterEndpoint(provider: AdapterProvider, model: string) {
  if (!curatedModel(provider, model)) throw new Error('Unreviewed provider model.');
  switch (provider) {
    case 'anthropic': return 'https://api.anthropic.com/v1/messages';
    case 'google': return `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`;
    case 'openrouter': return 'https://openrouter.ai/api/v1/chat/completions';
    case 'xai': return 'https://api.x.ai/v1/responses';
  }
}

export function bindAdapter(provider: AdapterProvider, id: string, effort: ReasoningEffort | undefined | null, apiKey: string, fetch: typeof globalThis.fetch) {
  const entry = curatedModel(provider, id);
  if (provider === 'openrouter') {
    if (!entry || id !== 'free' || effort) throw new Error('Unsupported OpenRouter model.');
    const router = createOpenAICompatible({ name: 'openrouter', baseURL: 'https://openrouter.ai/api/v1', apiKey, fetch, includeUsage: true });
    return { model: aisdk(router('openrouter/free')), providerOptions: {} };
  }
  const selected = effort ?? entry?.defaultEffort;
  if (!entry || !selected || !entry.efforts.includes(selected)) throw new Error('Unsupported provider reasoning.');
  switch (provider) {
    case 'anthropic': {
      if (selected !== 'low' && selected !== 'medium' && selected !== 'high' && selected !== 'max') throw new Error('Unsupported Anthropic effort.');
      const model = aisdk(createAnthropic({ apiKey, fetch })(id));
      const anthropic: AnthropicProviderOptions = { thinking: { type: 'adaptive' }, effort: selected, disableParallelToolUse: true };
      return { model, providerOptions: { anthropic } };
    }
    case 'google': {
      if (selected !== 'minimal' && selected !== 'low' && selected !== 'medium' && selected !== 'high') throw new Error('Unsupported Gemini effort.');
      const model = aisdk(createGoogleGenerativeAI({ apiKey, fetch })(id));
      const google: GoogleGenerativeAIProviderOptions = { thinkingConfig: { thinkingLevel: selected, includeThoughts: false } };
      return { model, providerOptions: { google } };
    }
    case 'xai': {
      if (selected !== 'low' && selected !== 'medium' && selected !== 'high' && selected !== 'xhigh') throw new Error('Unsupported xAI effort.');
      const model = aisdk(createXai({ apiKey, fetch }).responses(id));
      const xai: XaiResponsesProviderOptions = { reasoningEffort: selected, store: false, parallelToolCalls: false };
      return { model, providerOptions: { xai } };
    }
  }
}
