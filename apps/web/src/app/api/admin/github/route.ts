import { githubAdminAction } from '@overdot/core/trust';
import { githubAdmin, modelControl } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation, withWorkspace } from '@/server/http';

export function GET(request: Request) {
  return withWorkspace(request, async (_, accountId) => await modelControl(getDatabase()).isOperator(accountId)
    ? json(await githubAdmin(getDatabase()).overview()) : apiError('forbidden'));
}

export function POST(request: Request) {
  return withMutation(request, githubAdminAction, async (_, accountId, input) => {
    const result = await githubAdmin(getDatabase()).request(accountId, input);
    return result === 'saved' ? json({ saved: true }) : apiError(result);
  });
}
