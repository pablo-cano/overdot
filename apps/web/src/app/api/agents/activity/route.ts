import { apiError, json, withWorkspace } from '@/server/http';

export function GET(request: Request) {
  return withWorkspace(
    request,
    async (repo, _owner, scope) => {
      if (request.headers.get('x-overdot-workspace') !== (scope.organizationId ?? 'personal'))
        return apiError('forbidden');
      return json(await repo.agentActivity());
    },
    'work',
  );
}
