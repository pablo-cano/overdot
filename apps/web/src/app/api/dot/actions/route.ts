import { idSchema } from '@overdot/core';
import { webResearchEnabled } from '@overdot/core/config';
import {
  automationRepository,
  dotDecisions,
  organizationRepository,
  projectRepository,
} from '@overdot/db/workspace';
import { z } from 'zod';
import { getDatabase } from '@/server/context';
import { json, withMutation } from '@/server/http';

const query = z.strictObject({
  area: z.enum(['projects', 'automations', 'approvals', 'navigation']),
  before: idSchema.optional(),
});

export function POST(request: Request) {
  return withMutation(
    request,
    query,
    async (workspace, owner, { area, before }, scope) => {
      const db = getDatabase();
      if (area === 'navigation') {
        const scopeProjects = projectRepository(db, owner);
        const [conversations, projects, memberships] = await Promise.all([
          workspace.listConversations(),
          scopeProjects.recent(),
          scopeProjects.memberships(),
        ]);
        return json({ conversations, projects, memberships });
      }
      if (area === 'projects') {
        const { projects, olderThan } = await projectRepository(db, owner).list(before);
        const roster =
          scope.organizationId && scope.role !== 'member'
            ? await organizationRepository(db, scope.actorId).roster(scope.organizationId)
            : undefined;
        return json({
          items: projects.map(({ name, id }) => ({ name, id })),
          olderThan,
          members: roster?.members.map(({ name, role }) => ({ name, role })),
        });
      }
      if (area === 'automations') {
        const items = await automationRepository(db, owner).list();
        return json({ items: items.filter((item) => !item.cancelledAt), research: webResearchEnabled() });
      }
      return json({ items: await dotDecisions(db, owner, scope.actorId === owner) });
    },
    'work',
  );
}
