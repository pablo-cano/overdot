import { configuredStore } from '@overdot/db';
import { v1 } from '@overdot/db/workspace';
import { getDatabase, modelPermission } from '@/server/context';
import { readJson, json } from '@/server/http';
async function handler(request: Request) {
  try {
    const result = await v1(
      getDatabase(),
      { permit: modelPermission, store: configuredStore() },
      request,
      readJson,
    );
    return json(result.data, result.status);
  } catch {
    return json({ error: 'unexpected' }, 500);
  }
}
export { handler as GET, handler as POST };
