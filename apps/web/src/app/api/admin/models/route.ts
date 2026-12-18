import { generationProviderSchema, modelAdminActionSchema } from '@overdot/core';
import { modelControl } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation, withWorkspace } from '@/server/http';

export function GET(request: Request) {
  return withWorkspace(request, async (_, accountId) => {
    const control = modelControl(getDatabase());
    if (!await control.isOperator(accountId)) return apiError('forbidden');
    const target = generationProviderSchema.safeParse(new URL(request.url).searchParams.get('provider') ?? 'openai');
    return target.success ? json(await control.overview(target.data)) : apiError('invalid');
  });
}

export function POST(request: Request) {
  return withMutation(request, modelAdminActionSchema, async (_, accountId, data) => {
    const status = await modelControl(getDatabase()).mutate(accountId, data);
    return status === 'saved' ? json({ saved: true }) : apiError(status);
  });
}
