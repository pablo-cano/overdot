import { deploymentPolicy } from '@overdot/core/config';
import { modelControl } from '@overdot/db/workspace';
import { z } from 'zod';
import { checkRelease } from '@/server/community-release';
import { getDatabase } from '@/server/context';
import { apiError, json, withAccountMutation } from '@/server/http';

export function POST(request: Request) {
  return withAccountMutation(request, z.strictObject({}), async actor => {
    if (deploymentPolicy().commercial || process.env.OVERDOT_DESKTOP_PACKAGE === 'store' ||
        !(await modelControl(getDatabase()).isOperator(actor))) return apiError('forbidden');
    try {
      return json(await checkRelease());
    } catch {
      return json({ error: 'unavailable' }, 503);
    }
  });
}
