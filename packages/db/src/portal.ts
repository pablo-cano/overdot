import { createHash, randomBytes } from 'node:crypto';
import { defaultHome, storedHomeSchema, homeUpdateSchema, type HomeUpdate } from '@overdot/core';
import { and, eq, gt, sql } from 'drizzle-orm';
import type { Database } from './database';
import { account, communityHome, localOperators, passwordRecovery, session, user } from './schema';

export async function readHome(db: Database): Promise<HomeUpdate> {
  const [row] = await db.select().from(communityHome);
  return row ? { revision: row.revision, content: storedHomeSchema.parse(row.content) } : { revision: 0, content: defaultHome };
}

export async function publishHome(db: Database, actor: string, input: HomeUpdate) {
  const { revision, content } = homeUpdateSchema.parse(input);
  return db.transaction(async (tx) => {
    const [operator] = await tx.select().from(localOperators).where(eq(localOperators.accountId, actor)).for('share');
    if (!operator) return 'forbidden' as const;
    const values = { content, revision: revision + 1 };
    const [saved] = revision === 0
      ? await tx.insert(communityHome).values(values).onConflictDoNothing().returning()
      : await tx.update(communityHome).set(values).where(eq(communityHome.revision, revision)).returning();
    return saved ? values : 'revisionConflict' as const;
  });
}

const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const credential = eq(account.providerId, 'credential');
type Issuer = { email: string } | { userId: string; verify: (hash: string) => Promise<boolean> };

export function issueRecoveryCode(db: Database, issuer: Issuer) {
  return db.transaction(async (tx) => {
    const [owner] = await tx.select({ id: user.id, email: user.email, password: account.password })
      .from(account).innerJoin(user, eq(account.userId, user.id))
      .where(and(credential, 'email' in issuer ? eq(user.email, issuer.email) : eq(user.id, issuer.userId)))
      .for('update', { of: account });
    if (!owner?.password) return { error: 'invalid' } as const;
    const userId = owner.id;
    if ('verify' in issuer) {
      const [recent] = await tx.select().from(passwordRecovery).where(and(eq(passwordRecovery.userId, userId),
        gt(passwordRecovery.windowStart, sql`now() - interval '15 minutes'`)));
      if (recent && recent.failures >= 5) return { error: 'limited' } as const;
      if (!await issuer.verify(owner.password)) {
        const failed = { failures: (recent?.failures ?? 0) + 1, windowStart: recent?.windowStart ?? sql`now()` };
        await tx.insert(passwordRecovery).values({ userId, ...failed })
          .onConflictDoUpdate({ target: passwordRecovery.userId, set: failed });
        return { error: 'invalid' } as const;
      }
    }
    const code = randomBytes(32).toString('base64url');
    const data = {
      digest: digest(code),
      binding: digest(JSON.stringify([owner.email, owner.password])),
      expiresAt: 'verify' in issuer ? sql`now() + interval '365 days'` : sql`now() + interval '15 minutes'`,
      failures: 0,
    };
    await tx.insert(passwordRecovery).values({ userId, ...data })
      .onConflictDoUpdate({ target: passwordRecovery.userId, set: data });
    return { code } as const;
  });
}

export function redeemRecoveryCode(db: Database, email: string, code: string, hash: () => Promise<string>) {
  return db.transaction(async (tx) => {
    const valid = and(eq(passwordRecovery.digest, digest(code)), gt(passwordRecovery.expiresAt, sql`clock_timestamp()`));
    const [ticket] = await tx.select().from(passwordRecovery).where(valid);
    if (!ticket) return false;
    const [owner] = await tx.select({ id: account.id, password: account.password })
      .from(account).innerJoin(user, eq(account.userId, user.id))
      .where(and(credential, eq(account.userId, ticket.userId), eq(user.email, email)))
      .for('update', { of: account });
    if (!owner?.password || ticket.binding !== digest(JSON.stringify([email, owner.password]))) return false;
    const [used] = await tx.delete(passwordRecovery).where(and(valid, eq(passwordRecovery.userId, ticket.userId))).returning();
    if (!used) return false;
    await tx.update(account).set({ password: await hash(), updatedAt: sql`now()` }).where(eq(account.id, owner.id));
    await tx.delete(session).where(eq(session.userId, ticket.userId));
    return true;
  });
}
