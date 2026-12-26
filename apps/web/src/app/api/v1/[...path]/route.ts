import { configuredStore } from '@overdot/db';
import { streamSnapshots } from '@/server/status-stream';
import { v1, streamStatus } from '@overdot/db/workspace';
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
    const headers = 'headers' in result ? result.headers : undefined;
    if (
      result.status === 200 &&
      request.method === 'GET' &&
      request.headers.get('accept') === 'text/event-stream' &&
      /^\/api\/v1\/(tasks|workflows)\/[^/]+$/.test(new URL(request.url).pathname)
    ) {
      const read = () => streamStatus(getDatabase(), request);
      const initial = await read();
      if (initial.status !== 200) return json(initial.data, initial.status);
      const response = streamSnapshots(request, initial, read);
      if (headers) for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
      return response;
    }
    const response = json(result.data, result.status);
    if (headers) for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
    return response;
  } catch {
    return json({ error: 'unexpected' }, 500);
  }
}
export { handler as GET, handler as POST };
