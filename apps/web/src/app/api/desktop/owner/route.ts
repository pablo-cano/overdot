import { timingSafeEqual } from 'node:crypto';
import { passwordSchema } from '@overdot/core';
import { desktopCommunity, webConfig } from '@overdot/core/config';
import { modelControl } from '@overdot/db/workspace';
import { z } from 'zod';
import { getAuth, getDatabase } from '@/server/context';
import { apiError, json, readJson } from '@/server/http';

const owner = z.strictObject({
  name: z.string().trim().min(1).max(80),
  email: z.email().max(254).toLowerCase(),
  password: passwordSchema,
});

export async function POST(request: Request) {
  if (!desktopCommunity()) return apiError('notFound');
  const proof = request.headers.get('x-overdot-owner') ?? '';
  if (request.headers.get('origin') !== webConfig().origin || !/^[a-f0-9]{64}$/u.test(proof) ||
    !timingSafeEqual(Buffer.from(proof), Buffer.from(process.env.OVERDOT_DESKTOP_KEY!))) return apiError('forbidden');
  const data = owner.safeParse(await readJson(request));
  if (!data.success) return apiError('invalid');
  const control = modelControl(getDatabase());
  if (await control.hasOperator()) return apiError('forbidden');
  const { name, email, password } = data.data;
  const auth = await getAuth().$context;
  const created = await control.createDesktopOwner(name, email, await auth.password.hash(password));
  return created ? json({ created }, 201) : apiError('forbidden');
}
