import { toolJobSchema } from '@overdot/core';
import { toolWorkRepository } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

export function POST(request: Request) {
  return withMutation(request, toolJobSchema, async (_, ownerId, input) => {
    const result = await toolWorkRepository(getDatabase(), ownerId).submit(input);
    return typeof result === 'string' ? apiError(result) : json(result, 202);
  });
}
