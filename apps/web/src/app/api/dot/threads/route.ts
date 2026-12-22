import { idSchema, knowledgeSearchSchema } from '@overdot/core';
import { dotThreads, dotDecisions } from '@overdot/db/workspace';
import { z } from 'zod';
import { getDatabase } from '@/server/context';
import { json, withMutation } from '@/server/http';

const search = z.strictObject({
  agentId: idSchema.optional(),
  before: idSchema.optional(),
  query: knowledgeSearchSchema.optional(),
});
export function POST(request: Request) {
  return withMutation(
    request,
    search,
    async (_, owner, options, scope) => {
      const db = getDatabase();
      const [page, decisions] = await Promise.all([
        dotThreads(db, owner, options),
        options.query || options.before ? [] : dotDecisions(db, owner, scope.actorId === owner),
      ]);
      return json({ ...page, decisions });
    },
    'work',
  );
}
