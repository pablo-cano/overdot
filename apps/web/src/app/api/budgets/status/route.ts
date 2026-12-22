import { budgetStatus } from '@overdot/core';
import { deploymentPolicy } from '@overdot/core/config';
import { budgets } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

export function POST(request: Request) {
  return withMutation(request, budgetStatus, async (_, owner, { agentId, projectId }, scope) => {
    if (deploymentPolicy().commercial) return apiError('forbidden');
    const rows = await budgets(getDatabase(), owner, scope.actorId);
    if (!rows) return apiError('forbidden');
    const applicable = rows.filter((row) =>
      row.scope === 'agent' ? row.id === agentId : row.id === projectId,
    );
    return applicable.length === (projectId ? 2 : 1) ? json(applicable) : apiError('notFound');
  });
}
