import { getAuth } from '@/server/context';

export const GET = (request: Request) => getAuth().handler(request);
export const POST = GET;
