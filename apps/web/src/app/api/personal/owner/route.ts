import { createHash, timingSafeEqual } from 'node:crypto';
import { desktopCommunity, personalCommunity, webConfig } from '@overdot/core/config';
import { apiError } from '@/server/http';
import { createOwner } from '@/server/personal-owner';

const digest = (value: string) => createHash('sha256').update(value).digest();

export async function POST(request: Request) {
  if (!personalCommunity() || desktopCommunity()) return apiError('notFound');
  const proof = request.headers.get('x-overdot-activation') ?? '';
  if (request.headers.get('origin') !== webConfig().origin || !timingSafeEqual(digest(proof), digest(process.env.OVERDOT_OWNER_CODE!)))
    return apiError('forbidden');
  return createOwner(request, 'personal');
}
