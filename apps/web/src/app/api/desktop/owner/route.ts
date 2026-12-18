import { timingSafeEqual } from 'node:crypto';
import { desktopCommunity, webConfig } from '@overdot/core/config';
import { apiError } from '@/server/http';
import { createOwner } from '@/server/personal-owner';

export async function POST(request: Request) {
  if (!desktopCommunity()) return apiError('notFound');
  const proof = request.headers.get('x-overdot-owner') ?? '';
  if (request.headers.get('origin') !== webConfig().origin || !/^[a-f0-9]{64}$/u.test(proof) ||
    !timingSafeEqual(Buffer.from(proof), Buffer.from(process.env.OVERDOT_DESKTOP_KEY!))) return apiError('forbidden');
  return createOwner(request, 'desktop');
}
