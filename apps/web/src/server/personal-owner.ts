import { passwordSchema } from '@overdot/core';
import { modelControl } from '@overdot/db/workspace';
import { z } from 'zod';
import { getAuth, getDatabase } from '@/server/context';
import { apiError, json, readJson } from '@/server/http';

const owner = z.strictObject({
  name: z.string().trim().min(1).max(80),
  email: z.email().max(254).toLowerCase(),
  password: passwordSchema,
});

export async function createOwner(request: Request, method: 'desktop' | 'personal') {
  const data = owner.safeParse(await readJson(request));
  if (!data.success) return apiError('invalid');
  const control = modelControl(getDatabase());
  if (await control.hasOperator()) return apiError('forbidden');
  const { name, email, password } = data.data;
  const auth = await getAuth().$context;
  const created = await control.createPersonalOwner(name, email, await auth.password.hash(password), method);
  return created ? json({ created }, 201) : apiError('forbidden');
}
