import { studioTool } from '@overdot/core';
import { studioTools } from '@overdot/db/workspace';
import { getDatabase, modelPermission } from '@/server/context';
import { apiError, withMutation, json } from '@/server/http';
import { getPreferences } from '@/i18n/request';
export function POST(request: Request) {
  return withMutation(request, studioTool, async (workspace, owner, form, scope) => {
    await workspace.ensure();
    const result = await studioTools(
      getDatabase(),
      owner,
      scope.actorId,
      form,
      (await getPreferences()).locale,
      form.action === 'runCases' || form.action === 'fallback' || form.action === 'trial' ? await modelPermission(owner) : () => false,
    );
    return typeof result === 'string' ? apiError(result) : json(result);
  });
}
