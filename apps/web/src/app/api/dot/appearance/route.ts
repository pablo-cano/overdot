import { idSchema, limits } from '@overdot/core';
import { agentAppearanceSchema } from '@overdot/core/appearance';
import { personalizeDot } from '@overdot/db/workspace';
import { z } from 'zod';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

const edit = z.strictObject({
  agentId: idSchema,
  name: z
    .string()
    .trim()
    .min(1)
    .max(limits.name)
    .refine((s) => !s.includes('\0'))
    .nullable(),
  appearance: agentAppearanceSchema,
});
export function POST(request: Request) {
  return withMutation(request, edit, async (_, owner, { agentId, name, appearance }, scope) =>
    (await personalizeDot(getDatabase(), owner, scope.actorId, agentId, name, appearance))
      ? json({ saved: true })
      : apiError('forbidden'),
  );
}
