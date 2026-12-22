import { idSchema } from '@overdot/core';
import { transcriptionEnabled, webConfig } from '@overdot/core/config';
import { dictationAvailable, queueDictation, readDictation } from '@overdot/db/workspace';
import { getPreferences } from '@/i18n/request';
import { getDatabase } from '@/server/context';
import { readUpload } from '@/server/files';
import { apiError, json, withWorkspace } from '@/server/http';

function handle(request: Request) {
  if (
    !transcriptionEnabled() ||
    (request.method !== 'GET' && request.headers.get('origin') !== webConfig().origin)
  )
    return apiError('forbidden');
  return withWorkspace(request, async (_, owner, scope) => {
    const db = getDatabase();
    const id = idSchema.safeParse(new URL(request.url).searchParams.get('id')).data;
    if (!id || request.headers.get('x-overdot-workspace') !== (scope.organizationId ?? 'personal'))
      return apiError('invalid');
    if (request.method === 'POST') {
      if (!(await dictationAvailable(db, owner))) return apiError('providerUnavailable');
      const audio = await readUpload(request, 640044);
      if (!audio) return apiError('invalid');
      const result = await queueDictation(db, owner, scope.actorId, id, (await getPreferences()).locale, audio);
      return result === 'queued' ? json({ id }, 202) : apiError(result);
    }
    const result = await readDictation(db, owner, scope.actorId, id, request.method === 'DELETE');
    return result ? json(result) : apiError('notFound');
  });
}
export { handle as GET, handle as POST, handle as DELETE };
