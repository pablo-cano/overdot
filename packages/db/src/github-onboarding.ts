import { githubAdminAction, githubAppInventory, githubInstallationPreview, type GitHubAdminAction, type GitHubAppInventory, type GitHubInstallationPreview, type GitHubOnboardingState } from '@overdot/core/trust';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { Database } from './database';
import { bindGitHubConnection, disableGitHubConnection } from './github-repositories';
import { githubConnections, githubOnboarding, localOperators, operatorEvents, user, workspaces } from './schema';
import { wallTime } from './task-storage';

const singleton = eq(githubOnboarding.id, true);

export function githubAdmin(db: Database) {
  return {
    async overview() {
      const [[current], accounts, connections] = await Promise.all([
        db.select({ state: githubOnboarding.state, version: githubOnboarding.version, inventory: githubOnboarding.inventory, preview: githubOnboarding.preview, credentialPresent: githubOnboarding.credentialPresent,
          checkedAt: githubOnboarding.checkedAt }).from(githubOnboarding).where(singleton),
        db.select({ id: user.id, name: user.name }).from(workspaces).innerJoin(user, eq(workspaces.ownerId, user.id)).orderBy(asc(user.name), asc(user.id)).limit(200),
        db.select({ ownerId: githubConnections.ownerId, installationId: githubConnections.installationId, enabled: githubConnections.enabled, approved: githubConnections.approved }).from(githubConnections).where(eq(githubConnections.enabled, true)).limit(200),
      ]);
      return { current: current ? { ...current, checkedAt: current.checkedAt?.toISOString() ?? null } : null, accounts, connections };
    },
    async request(actor: string, raw: GitHubAdminAction) {
      const input = githubAdminAction.parse(raw);
      return db.transaction(async (tx) => {
        const [operator] = await tx.select({ id: localOperators.accountId }).from(localOperators).where(eq(localOperators.accountId, actor));
        if (!operator) return 'forbidden' as const;
        await tx.insert(githubOnboarding).values({ id: true }).onConflictDoNothing();
        const [row] = await tx.select({ value: githubOnboarding, fresh: sql<boolean>`${githubOnboarding.checkedAt} is not null and ${githubOnboarding.checkedAt} > ${wallTime} - interval '5 minutes'` })
          .from(githubOnboarding).where(singleton).for('update');
        if (!row) return 'unexpected' as const;
        const { value, fresh } = row;
        if (input.action === 'revoke') {
          const [connection] = await tx.select({ id: githubConnections.id }).from(githubConnections).where(eq(githubConnections.ownerId, input.ownerId)).for('update');
          if (!connection) return 'notFound' as const;
          await disableGitHubConnection(tx, input.ownerId, connection.id);
          if (value.preview || value.installationId) await tx.update(githubOnboarding).set({ state: 'unchecked', version: value.version + 1, installationId: null, preview: null, checkedAt: null, startedAt: null }).where(singleton);
        } else if (input.action === 'assign') {
          const preview = value.preview;
          if (!value.credentialPresent || !fresh || value.state !== 'ready' || input.version !== value.version || preview?.installationId !== input.installationId ||
            !input.repositoryIds.every((id) => preview.repositories.some((repo) => repo.id === id))) return 'invalid' as const;
          if (!await bindGitHubConnection(tx, { ownerId: input.ownerId, installationId: input.installationId, repositoryIds: input.repositoryIds }, preview.repositories)) return 'notFound' as const;
        } else {
          if (value.state === 'queued' || value.state === 'working') return 'busy' as const;
          if (input.action === 'preview' && !value.inventory?.installations.some((install) => install.id === input.installationId && install.selectedReadOnly)) return 'invalid' as const;
          await tx.update(githubOnboarding).set({ state: 'queued', version: value.version + 1, installationId: input.action === 'preview' ? input.installationId : null,
            inventory: input.action === 'test' ? null : value.inventory, preview: null, checkedAt: null, startedAt: null,
          }).where(singleton);
        }
        await tx.insert(operatorEvents).values({ actor, action: `github_${input.action}`, detail: input });
        return 'saved' as const;
      });
    },
    async take(appId?: number) {
      const credentialPresent = appId !== undefined;
      return db.transaction(async (tx) => {
        await tx.insert(githubOnboarding).values({ id: true, credentialPresent }).onConflictDoNothing();
        await tx.update(githubOnboarding).set({ credentialPresent }).where(and(singleton, sql`${githubOnboarding.credentialPresent} <> ${credentialPresent}`));
        await tx.update(githubOnboarding).set({ state: 'unchecked', inventory: null, preview: null, checkedAt: null, installationId: null })
          .where(and(singleton, sql`${githubOnboarding.inventory} is not null and (${githubOnboarding.inventory}->'app'->>'id') is distinct from ${appId ? String(appId) : null}`));
        await tx.update(githubOnboarding).set({ state: 'unavailable', preview: null, checkedAt: wallTime }).where(and(singleton, eq(githubOnboarding.state, 'working'), sql`${githubOnboarding.startedAt} < ${wallTime} - interval '30 seconds'`));
        const [row] = await tx.update(githubOnboarding).set({ state: 'working', startedAt: wallTime }).where(and(singleton, eq(githubOnboarding.state, 'queued')))
          .returning({ version: githubOnboarding.version, installationId: githubOnboarding.installationId, inventory: githubOnboarding.inventory });
        return row;
      });
    },
    async finish(version: number, state: GitHubOnboardingState, inventory?: GitHubAppInventory | null, preview?: GitHubInstallationPreview) {
      await db.update(githubOnboarding).set({ state, inventory: inventory ? githubAppInventory.parse(inventory) : null, preview: preview ? githubInstallationPreview.parse(preview) : null, checkedAt: wallTime })
        .where(and(singleton, eq(githubOnboarding.version, version), eq(githubOnboarding.state, 'working')));
    },
  };
}
