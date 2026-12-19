import { randomUUID } from 'node:crypto';
import { curatedModel, modelCatalogId, modelExternalId, modelProvider, supportedOpenAIModels, type CatalogModel, type GenerationProvider, type ModelAdminAction, type ModelConnectionState } from '@overdot/core';
import { and, asc, desc, eq, lt, sql } from 'drizzle-orm';
import type { Database } from './database';
import { account, agents, localOperators, modelGrants, modelProviders, operatorEvents, providerModels, user, workspaces } from './schema';
import type { TaskTransaction } from './task-storage';
import { platformRole } from './platform';

const openai = eq(modelProviders.id, 'openai');

export async function effectiveAccountModels(db: Database | TaskTransaction, accountId: string, beforeBootstrap: readonly CatalogModel[]) {
  const [existing] = await db.select({ id: modelProviders.id }).from(modelProviders).where(openai);
  const rows = await db.select({ id: providerModels.id, provider: providerModels.provider, efforts: providerModels.efforts, defaultModel: modelProviders.defaultModel }).from(modelGrants)
    .innerJoin(providerModels, eq(providerModels.id, modelGrants.modelId)).innerJoin(modelProviders, eq(modelProviders.id, providerModels.provider))
    .where(and(eq(modelGrants.accountId, accountId), eq(modelProviders.enabled, true), eq(providerModels.enabled, true), eq(providerModels.discovered, true),
      sql`(${providerModels.provider} = 'openai' or (${modelProviders.connection} = 'ready' and ${modelProviders.credentialPresent}))`))
    .orderBy(sql`(${providerModels.id} = ${modelProviders.defaultModel}) desc nulls last`, asc(providerModels.id));
  const models = rows.flatMap(({ id, provider, efforts }) => {
    if (provider === 'deterministic') return [];
    const model = curatedModel(provider, modelExternalId(provider, id));
    return model ? [{ ...model, efforts: model.efforts.filter((effort) => efforts.includes(effort)) }] : [];
  });
  return existing ? models : [...beforeBootstrap, ...models];
}

export async function effectiveOpenAIModels(db: Database | TaskTransaction, accountId: string, beforeBootstrap: readonly CatalogModel[]) {
  return (await effectiveAccountModels(db, accountId, beforeBootstrap)).filter((model) => modelProvider(model) === 'openai');
}

async function claimOperator(tx: TaskTransaction, accountId: string, method: 'desktop' | 'personal' | 'setup-token') {
  await tx.execute(sql`select pg_advisory_xact_lock(331322610, 3)`);
  const [existing] = await tx.select({ id: localOperators.accountId }).from(localOperators).limit(1);
  if (existing) return false;
  const [workspace] = await tx.select({ id: workspaces.ownerId }).from(workspaces).where(eq(workspaces.ownerId, accountId));
  if (!workspace) return false;
  await tx.insert(localOperators).values({ accountId });
  await tx.insert(modelProviders).values({ id: 'openai' }).onConflictDoNothing();
  await tx.insert(operatorEvents).values({ actor: accountId, action: 'bootstrap', detail: { method, models: [] } });
  return true;
}

export function modelControl(db: Database) {
  return {
    async isOperator(accountId: string) {
      const [entry] = await db.select({ id: localOperators.accountId }).from(localOperators).where(eq(localOperators.accountId, accountId));
      return Boolean(entry);
    },
    async hasOperator() {
      const [row] = await db.select({ id: localOperators.accountId }).from(localOperators).limit(1);
      return !!row;
    },
    async claimInitialOperator(accountId: string) {
      return db.transaction((tx) => claimOperator(tx, accountId, 'setup-token'));
    },
    async createPersonalOwner(name: string, email: string, passwordHash: string, method: 'desktop' | 'personal') {
      return db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(331322610, 3)`);
        if ((await tx.select({ id: user.id }).from(user).limit(1)).length) return false;
        const id = randomUUID();
        await tx.insert(user).values({ id, name, email, emailVerified: false });
        await tx.insert(account).values({ id: randomUUID(), accountId: id, userId: id, providerId: 'credential', password: passwordHash });
        await tx.insert(workspaces).values({ ownerId: id });
        await tx.insert(agents).values({ ownerId: id });
        if (!await claimOperator(tx, id, method)) throw new Error('Cannot initialize desktop owner.');
        return true;
      });
    },
    async bootstrap(exactName: string) {
      return db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(331322610, 3)`);
        const [existing] = await tx.select({ id: localOperators.accountId }).from(localOperators).limit(1);
        const matches = await tx.select({ id: user.id }).from(user).innerJoin(workspaces, eq(workspaces.ownerId, user.id)).where(eq(user.name, exactName)).limit(2);
        const accountId = matches.length === 1 ? matches[0]?.id : undefined;
        if (!accountId || (existing && existing.id !== accountId)) return false;
        if (existing) return true;
        await tx.insert(localOperators).values({ accountId });
        await tx.insert(modelProviders).values({ id: 'openai', enabled: true, defaultModel: 'gpt-5.4-nano', requested: 1 });
        await tx.insert(providerModels).values(supportedOpenAIModels.map((entry) => ({ id: entry.id, provider: 'openai' as const, enabled: true, efforts: [...entry.efforts] })));
        await tx.insert(modelGrants).values(supportedOpenAIModels.map(({ id }) => ({ modelId: id, accountId })));
        await tx.update(workspaces).set({ preferredProvider: 'openai', preferredModel: 'gpt-5.4-nano', preferredEffort: null }).where(eq(workspaces.ownerId, accountId));
        await tx.insert(operatorEvents).values({ actor: accountId, action: 'bootstrap', detail: { models: supportedOpenAIModels.map(({ id }) => id) } });
        return true;
      });
    },
    async providerStatuses() {
      const [providers, models] = await Promise.all([
        db.select({ id: modelProviders.id, enabled: modelProviders.enabled, connection: modelProviders.connection, checkedAt: modelProviders.checkedAt }).from(modelProviders),
        db.select({ id: providerModels.id, provider: providerModels.provider, enabled: providerModels.enabled,
          granted: sql<boolean>`exists (select 1 from ${modelGrants} where ${modelGrants.modelId} = ${providerModels.id})`,
        }).from(providerModels).where(eq(providerModels.discovered, true)),
      ]);
      return providers.flatMap(({ id, ...provider }) => {
        if (id === 'deterministic') return [];
        const compatible = models.filter((model) => model.provider === id && curatedModel(id, modelExternalId(id, model.id)));
        const enabledModels = compatible.filter(({ enabled }) => enabled);
        return [{ ...provider, id, compatible: compatible.length, enabledModels: enabledModels.length, grantedModels: enabledModels.filter(({ granted }) => granted).length }];
      });
    },
    async accountAccess() {
      const [accounts, grants, models] = await Promise.all([
        db.select({ id: user.id, name: user.name }).from(user).orderBy(asc(user.name), asc(user.id)),
        db.select().from(modelGrants),
        db.select({
          id: providerModels.id, provider: providerModels.provider,
          enabled: providerModels.enabled, discovered: providerModels.discovered,
          providerEnabled: modelProviders.enabled,
        }).from(providerModels).innerJoin(modelProviders, eq(modelProviders.id, providerModels.provider))
          .orderBy(asc(providerModels.id)),
      ]);
      return { accounts, grants, models };
    },
    async overview(target: GenerationProvider = 'openai') {
      const [[provider], models, grants, accounts, events] = await Promise.all([
        db.select().from(modelProviders).where(eq(modelProviders.id, target)),
        db.select().from(providerModels).where(eq(providerModels.provider, target)).orderBy(asc(providerModels.id)),
        db.select({ accountId: modelGrants.accountId, modelId: modelGrants.modelId }).from(modelGrants).innerJoin(providerModels, eq(providerModels.id, modelGrants.modelId)).where(eq(providerModels.provider, target)),
        db.select({ id: user.id, name: user.name }).from(user).orderBy(asc(user.name), asc(user.id)),
        db.select({ id: operatorEvents.id, action: operatorEvents.action, createdAt: operatorEvents.createdAt }).from(operatorEvents).where(sql`${operatorEvents.action} in ('bootstrap','refresh','provider','model','grant')`).orderBy(desc(operatorEvents.id)).limit(12),
      ]);
      return { provider: provider ?? { id: target, enabled: false, defaultModel: null, connection: 'unchecked' as const, credentialPresent: false, checkedAt: null, requested: 0, processed: 0 }, models, grants, accounts, events };
    },
    async mutate(actor: string, input: ModelAdminAction, authority:'local'|'platform'='local') {
      const target = input.providerId ?? 'openai';
      return db.transaction(async (tx) => {
        const authorized=authority==='platform' ? (await platformRole(tx,actor))==='operator' : (await tx.select({ accountId: localOperators.accountId }).from(localOperators).where(eq(localOperators.accountId, actor))).length>0;
        if (!authorized) return 'forbidden';
        if (target !== 'openai' || authority==='platform') await tx.insert(modelProviders).values({ id: target }).onConflictDoNothing();
        const ownProvider = eq(modelProviders.id, target);
        const [policy] = await tx.select().from(modelProviders).where(ownProvider).for('update');
        if (!policy) return 'notFound';
        if (input.action === 'refresh') {
          if (policy.requested !== policy.processed) return 'busy';
          await tx.update(modelProviders).set({ requested: policy.requested + 1 }).where(ownProvider);
        } else if (input.action === 'provider') {
          await tx.update(modelProviders).set({ enabled: input.enabled }).where(ownProvider);
        } else {
          const [row] = await tx.select().from(providerModels).where(and(eq(providerModels.id, input.id), eq(providerModels.provider, target)));
          const model = curatedModel(target, modelExternalId(target, input.id));
          if (!row || !model) return 'notFound';
          if (input.action === 'model') {
            if ((input.enabled && !row.discovered) || (input.isDefault && !input.enabled) || (input.enabled && model.efforts.length > 0 && !input.efforts.length) || input.efforts.some((effort) => !model.efforts.includes(effort))) return 'invalid';
            await tx.update(providerModels).set({ enabled: input.enabled, efforts: [...new Set(input.efforts)] }).where(eq(providerModels.id, input.id));
            if (input.isDefault || policy.defaultModel === input.id) {
              await tx.update(modelProviders).set({ defaultModel: input.isDefault ? input.id : null }).where(ownProvider);
            }
          } else {
            const [account] = await tx.select({ id: user.id }).from(user).where(eq(user.id, input.accountId));
            if (!account) return 'notFound';
            if (input.allowed) {
              if (!row.discovered || !row.enabled) return 'invalid';
              await tx.insert(modelGrants).values({ accountId: account.id, modelId: row.id }).onConflictDoNothing();
            } else await tx.delete(modelGrants).where(and(eq(modelGrants.accountId, account.id), eq(modelGrants.modelId, row.id)));
          }
        }
        await tx.insert(operatorEvents).values({ actor, action: input.action, detail: input });
        return 'saved';
      });
    },
    async activateFreeAgent(actor: string) {
      return db.transaction(async (tx) => {
        const [operator] = await tx.select().from(localOperators).where(eq(localOperators.accountId, actor));
        if (!operator) return 'forbidden' as const;
        const id = modelCatalogId('openrouter', 'free');
        const provider = eq(modelProviders.id, 'openrouter');
        const [policy] = await tx.select().from(modelProviders).where(provider).for('update');
        if (!policy?.credentialPresent || policy.connection !== 'ready' || policy.requested !== policy.processed)
          return 'providerUnavailable' as const;
        const model = and(eq(providerModels.provider, 'openrouter'), eq(providerModels.id, id));
        const [entry] = await tx.select().from(providerModels).where(model);
        if (!entry?.discovered) return 'providerUnavailable' as const;
        if (!policy.enabled || !entry.enabled) {
          const grants = await tx.select().from(modelGrants).where(eq(modelGrants.modelId, id));
          if (grants.some(grant => grant.accountId !== actor)) return 'forbidden' as const;
        }
        const detail = { providerId: 'openrouter', id, accountId: actor, source: 'welcome' };
        if (!policy.enabled) {
          await tx.update(modelProviders).set({ enabled: true }).where(provider);
          await tx.insert(operatorEvents).values({ actor, action: 'provider', detail: { ...detail, enabled: true } });
        }
        if (!entry.enabled) {
          await tx.update(providerModels).set({ enabled: true }).where(model);
          await tx.insert(operatorEvents).values({ actor, action: 'model', detail: { ...detail, enabled: true } });
        }
        const [grant] = await tx.insert(modelGrants).values({ accountId: actor, modelId: id }).onConflictDoNothing().returning();
        if (grant) await tx.insert(operatorEvents).values({ actor, action: 'grant', detail: { ...detail, allowed: true } });
        const [existing] = await tx.select({ id: agents.id }).from(agents).where(and(
          eq(agents.ownerId, actor), eq(agents.provider, 'openrouter'), eq(agents.model, 'free'), eq(agents.name, 'OpenRouter Free')
        )).limit(1);
        if (existing) return existing;
        const [agent] = await tx.insert(agents).values({
          ownerId: actor, name: 'OpenRouter Free', provider: 'openrouter', model: 'free', knowledgeAccess: false,
        }).returning({ id: agents.id });
        if (!agent) throw Error('Could not create agent');
        return agent;
      });
    },
    async pendingRefresh(target: GenerationProvider = 'openai') {
      const [row] = await db.select({ requested: modelProviders.requested }).from(modelProviders)
        .where(and(eq(modelProviders.id, target), lt(modelProviders.processed, modelProviders.requested)));
      return row?.requested;
    },
    async observeCredential(target: Exclude<GenerationProvider, 'openai'>, present: boolean) {
      await db.insert(modelProviders).values({ id: target, credentialPresent: present }).onConflictDoUpdate({ target: modelProviders.id,
        set: { credentialPresent: present, connection: present ? 'unchecked' : 'noCredential' }, setWhere: sql`${modelProviders.credentialPresent} <> ${present}`,
      });
    },
    async publishRefresh(version: number, status: ModelConnectionState, credentialPresent: boolean, ids: readonly string[], target: GenerationProvider = 'openai') {
      return db.transaction(async (tx) => {
        const [updated] = await tx.update(modelProviders).set({ connection: status, credentialPresent, checkedAt: sql`now()`, processed: version })
          .where(and(eq(modelProviders.id, target), eq(modelProviders.requested, version), lt(modelProviders.processed, version))).returning({ id: modelProviders.id });
        if (!updated || status !== 'ready') return;
        await tx.update(providerModels).set({ discovered: false }).where(eq(providerModels.provider, target));
        const safeIds = [...new Set(ids.filter((id) => (target === 'openai' ? /^(?!(?:anthropic|google|xai|openrouter):)[a-zA-Z0-9._:-]{1,140}$/u : /^[a-zA-Z0-9._-]{1,120}$/u).test(id)))].slice(0, 1000);
        if (safeIds.length) await tx.insert(providerModels).values(safeIds.map((id) => ({ id: modelCatalogId(target, id), provider: target, discovered: true, efforts: [...(curatedModel(target, id)?.efforts ?? [])] })))
          .onConflictDoUpdate({ target: providerModels.id, set: { discovered: true }, setWhere: eq(providerModels.provider, target) });
      });
    },
  };
}
