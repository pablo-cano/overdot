import { connectorAction } from '@overdot/core';
import { connectorProfiles } from '@overdot/core/config';
import { connectorRepository, taskRepository } from '@overdot/db/workspace';
import { getTranslations } from 'next-intl/server';
import { getPreferences } from '@/i18n/request';
import { getDatabase, modelPermission } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

export function POST(request: Request) {
  return withMutation(request, connectorAction, async (_, owner, data, scope) => {
    const db = getDatabase(),
      connections = connectorRepository(db, owner);
    if (data.action === 'analyze') {
      const connection = (await connections.list()).find((c) => c.id === data.id && c.revision === data.revision);
      const profile = connection?.manual
        ? { id: connection.profile, url: connection.manual.url }
        : connectorProfiles(owner).find((p) => p.id === connection?.profile);
      if (!profile || !connection?.agentId || !connection.enabled || connection.state !== 'ready')
        return apiError('forbidden');
      const { locale } = await getPreferences();
      const t = await getTranslations({ locale, namespace: 'Hub' });
      const task = await taskRepository(db, owner).create(
        {
          requestId: data.requestId,
          locale,
          initiatorId: scope.organizationId ? scope.actorId : undefined,
          agentId: connection.agentId,
          connectorPin: { id: connection.id, revision: connection.revision, dynamic: !!connection.manual?.dynamic },
          objective:
            connection.manual?.dynamic && data.objective
              ? data.objective
              : t('mcpObjective', {
                  name: connection.name,
                  source: profile.id === 'open-meteo' ? 'Open-Meteo' : new URL(profile.url).hostname,
                }),
        },
        await modelPermission(owner),
      );
      return 'error' in task ? apiError(task.error) : json(task, 202);
    }
    const result = await connections.change(scope.actorId, data);
    return typeof result === 'string' ? apiError(result) : json(result);
  });
}
