import { modelPreferenceSchema, modelProvider, permitsModel } from '@overdot/core';
import { accountModels } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

export function PATCH(request: Request) {
  return withMutation(request, modelPreferenceSchema, async (workspace, ownerId, data) => {
    const models = await accountModels(ownerId);
    const choice = data.provider !== 'deterministic' ? { ...data, model: data.model ?? models.find((entry) => modelProvider(entry) === data.provider)?.id } : data;
    if (!permitsModel(choice, models)) return apiError('providerUnavailable');
    await workspace.ensure();
    return json(await workspace.saveModelPreference(choice));
  });
}
