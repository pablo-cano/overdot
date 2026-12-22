import { isPublicSite } from './site';
import { timingSafeEqual } from 'node:crypto';
import { cache } from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import {
  allowedOpenAIModels,
  databaseUrl,
  singleOwner,
  managedCommunity,
  deploymentFence,
  deploymentPolicy,
  transactionPooling,
  webConfig,
} from '@overdot/core/config';
import {
  idSchema,
  isOrganizationPrincipal,
  permitsModel,
  personalWorkspace,
  type ModelPermission,
} from '@overdot/core';
import { connectDatabase, type Database } from '@overdot/db';
import { authSchema } from '@overdot/db/schema';
import {
  accountView,
  effectiveAccountModels,
  modelControl,
  organizationAccess,
  workspaceRepository,
} from '@overdot/db/workspace';
import { authCookiePrefix } from './auth-cookie';

let database: Database | undefined;
export function getDatabase() {
  if (isPublicSite()) throw Error('The public site has no database.');
  return database ??= connectDatabase(databaseUrl(), { transactionPooling: transactionPooling() }).db;
}

function createAuth() {
  const { origin, secret } = webConfig();
  const fence = deploymentFence();
  const cookiePrefix = authCookiePrefix(origin, fence, process.env.OVERDOT_COMMUNITY_COOKIE_ID);
  return betterAuth({
    appName: 'overdot',
    baseURL: origin,
    secret,
    trustedOrigins: [origin],
    database: drizzleAdapter(getDatabase(), { provider: 'pg', schema: authSchema, transaction: true }),
    databaseHooks: managedCommunity()
      ? {
          user: {
            create: {
              before: async (_, ctx) => {
                const supplied = ctx?.headers?.get('x-overdot-invite') ?? '';
                const expected = process.env.OVERDOT_INVITE_CODE ?? '';
                if (
                  !/^[a-f0-9]{64}$/u.test(supplied) ||
                  !/^[a-f0-9]{64}$/u.test(expected) ||
                  !timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))
                )
                  return false;
              },
            },
          },
        }
      : undefined,
    emailAndPassword: { enabled: true, disableSignUp: singleOwner(), minPasswordLength: 12, maxPasswordLength: 128 },
    session: { expiresIn: 60 * 60 * 24 * 7, cookieCache: { enabled: false } },
    advanced: { useSecureCookies: origin.startsWith('https:'), cookiePrefix },
    logger: { level: 'error', log: () => console.error(JSON.stringify({ event: 'auth_error' })) },
  });
}

let auth: ReturnType<typeof createAuth> | undefined;
export const getAuth = () => (auth ??= createAuth());

export const readSession = cache(async () => {
  if (isPublicSite()) return null;
  const requestHeaders = await headers();
  return getAuth().api.getSession({ headers: requestHeaders });
});

export const workspaceCookie = () => `overdot.workspace.${new URL(webConfig().origin).port || '443'}`;
export async function activeWorkspace(actorId: string, requestHeaders: Headers) {
  if (isOrganizationPrincipal(actorId)) return undefined;
  if (!deploymentPolicy().organizations) return personalWorkspace(actorId);
  const name = workspaceCookie();
  const value = requestHeaders
    .get('cookie')
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1);
  if (!value) return personalWorkspace(actorId);
  const id = idSchema.safeParse(value);
  return id.success ? organizationAccess(getDatabase(), actorId, id.data) : undefined;
}

export const requireWorkspace = cache(async () => {
  const session = await readSession();
  if (!session || isOrganizationPrincipal(session.user.id)) redirect('/sign-in');
  const granted = await activeWorkspace(session.user.id, await headers());
  const scope = granted ?? personalWorkspace(session.user.id);
  const { ownerId } = scope;
  const repository = workspaceRepository(getDatabase(), ownerId);
  await repository.ensure();
  const [models, operator] = await Promise.all([
    accountModels(ownerId),
    scope.organizationId ? false : modelControl(getDatabase()).isOperator(session.user.id),
  ]);
  return { user: session.user, ownerId, scope, invalidSelection: !granted, repository, models, operator };
});

export function accountModels(ownerId: string) {
  return effectiveAccountModels(getDatabase(), ownerId, allowedOpenAIModels(ownerId));
}

export async function modelPermission(ownerId: string): Promise<ModelPermission> {
  const models = await accountModels(ownerId);
  return (choice) => permitsModel(choice, models);
}

export const presentation = cache(async () => {
  const {user}=await requireWorkspace();
  return accountView(getDatabase(),user.id);
});
