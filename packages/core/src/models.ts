export const generationProviders = ['openai', 'anthropic', 'google', 'xai', 'openrouter'] as const;
export const providers = ['deterministic', ...generationProviders] as const;
export type GenerationProvider = (typeof generationProviders)[number];
export type Provider = (typeof providers)[number];

export const openAIReasoningEfforts = ['none', 'low', 'medium', 'high', 'xhigh'] as const;
export const reasoningEfforts = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const;
export type ReasoningEffort = (typeof reasoningEfforts)[number];
export type CatalogModel = { id: string; provider?: GenerationProvider; efforts: readonly ReasoningEffort[]; defaultEffort?: ReasoningEffort; maximum?: ReasoningEffort };
export type OpenAIModel = CatalogModel;

export const supportedOpenAIModels: readonly CatalogModel[] = [
  { id: 'gpt-5.4-nano', efforts: openAIReasoningEfforts, defaultEffort: 'none', maximum: 'xhigh' },
  { id: 'gpt-5.4-mini', efforts: openAIReasoningEfforts, defaultEffort: 'none', maximum: 'xhigh' },
  { id: 'gpt-4.1-mini', efforts: [] },
];

export const supportedAdapterModels: readonly (CatalogModel & { provider: Exclude<GenerationProvider, 'openai'> })[] = [
  { provider: 'anthropic', id: 'claude-sonnet-4-6', efforts: ['low', 'medium', 'high', 'max'], defaultEffort: 'medium', maximum: 'max' },
  { provider: 'google', id: 'gemini-3.5-flash', efforts: ['minimal', 'low', 'medium', 'high'], defaultEffort: 'low', maximum: 'high' },
  { provider: 'openrouter', id: 'free', efforts: [] },
  { provider: 'xai', id: 'grok-4.6', efforts: ['low', 'medium', 'high', 'xhigh'], defaultEffort: 'low', maximum: 'xhigh' },
];

export const supportedModels: readonly CatalogModel[] = [...supportedOpenAIModels, ...supportedAdapterModels];
export const modelProvider = (entry: CatalogModel) => entry.provider ?? 'openai';
export const modelCatalogId = (provider: GenerationProvider, id: string) => provider === 'openai' ? id : `${provider}:${id}`;
export const modelExternalId = (provider: GenerationProvider, id: string) => provider === 'openai' ? id : id.slice(provider.length + 1);
export const curatedModel = (provider: GenerationProvider, id: string) => supportedModels.find((entry) => modelProvider(entry) === provider && entry.id === id);
export const codingProvider = (provider: Provider) => provider === 'deterministic' || provider === 'openai';

export type AgentModel = { provider: Provider; model?: string | null; reasoningEffort?: ReasoningEffort | null };
export type ModelPermission = (choice: AgentModel) => boolean;

export function permitsModel(choice: AgentModel, available: readonly CatalogModel[]): boolean {
  if (choice.provider === 'deterministic') return !choice.model && !choice.reasoningEffort;
  const model = available.find((entry) => modelProvider(entry) === choice.provider && entry.id === choice.model);
  if (!model) return false;
  const effort = choice.reasoningEffort ?? model.defaultEffort;
  return !effort || model.efforts.includes(effort);
}

export function newAgentDefault(preference: AgentModel, models: readonly CatalogModel[]): AgentModel {
  if (preference.provider === 'deterministic') return { provider: 'deterministic' };
  if (permitsModel(preference, models)) return preference;
  const model = models.find((entry) => modelProvider(entry) === preference.provider);
  if (!model) return { provider: 'deterministic' };
  const reasoningEffort = model.defaultEffort && !model.efforts.includes(model.defaultEffort) ? model.efforts[0] : undefined;
  return { provider: preference.provider, model: model.id, reasoningEffort };
}
