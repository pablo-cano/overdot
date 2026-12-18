import { flowAction } from '@overdot/core';
import { webResearchEnabled } from '@overdot/core/config';
import { startFlow } from '@overdot/db/workspace';
import { getDatabase, modelPermission } from '@/server/context';
import { apiError, withMutation, json } from '@/server/http';
import { getPreferences } from '@/i18n/request';
export function POST(request: Request) {
  return withMutation(request, flowAction, async (workspace, owner, form, scope) => {
    if (
      owner !== scope.actorId ||
      ((form.action === 'batch' || form.action === 'retry') && !webResearchEnabled())
    )
      return apiError('forbidden');
    await workspace.ensure();
    const result = await startFlow(
      getDatabase(),
      owner,
      form,
      (await getPreferences()).locale,
      await modelPermission(owner),
    );
    return typeof result === 'string' ? apiError(result) : json(result);
  });
}
