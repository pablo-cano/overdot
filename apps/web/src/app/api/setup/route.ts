import { desktopCommunity } from '@overdot/core/config';
import { modelControl } from '@overdot/db/workspace';
import { z } from 'zod';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';
import { matchesSetupToken } from '@/server/setup';

const input = z.strictObject({ token: z.string().regex(/^[a-f0-9]{64}$/u) });

export function POST(request: Request) {
  if (desktopCommunity()) return apiError('notFound');
  return withMutation(request, input, async (workspace, ownerId, { token }) => {
    if (!matchesSetupToken(token)) return apiError('forbidden');
    await workspace.ensure();
    return await modelControl(getDatabase()).claimInitialOperator(ownerId) ? json({ claimed: true }, 201) : apiError('forbidden');
  });
}
