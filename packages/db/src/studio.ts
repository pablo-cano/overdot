import { randomUUID } from 'node:crypto';
import {
  recipeSchema,
  referenceServers,
  skillLimits,
  starterRecipes,
  storeAction,
  teamSchema,
  type AgentModel,
  type ApiError,
  type Locale,
  type Release,
  type StoreAction,
  type TeamMember,
} from '@overdot/core';
import { eq, sql } from 'drizzle-orm';
import type { Database } from './database';
import { agents, agentSkills, mcpConnections, skillRevisions, workspaceSkills, workspaces } from './schema';
import { lockWorkspaceManager } from './workspace-authority';
import { catalog, publishedRecipe } from './marketplace';
import { insertConnector } from './studio-connectors';

type Receipt = { id: string } | ApiError;
export function studioRepository(db: Database, ownerId: string) {
  return {
    async team(project: string) {
      const row = (
        await db.execute<{ revision: number; members: TeamMember[] }>(sql`select p.team_revision as revision,coalesce((
        select jsonb_agg(jsonb_build_object('agentId',agent_id,'responsibility',responsibility,'coordinator',coordinator) order by coordinator desc,agent_id)
        from project_agent where owner_id=p.owner_id and project_id=p.id),'[]'::jsonb) as members
        from project p where p.owner_id=${ownerId} and p.id=${project}`)
      ).rows[0];
      return row;
    },
    async saveTeam(actor: string, project: string, input: unknown): Promise<Receipt> {
      const form = teamSchema.safeParse(input);
      if (!form.success) return 'invalid';
      const { expectedRevision, members } = form.data;
      return db.transaction(async (tx) => {
        if (!(await lockWorkspaceManager(tx, ownerId, actor))) return 'forbidden';
        const row = (
          await tx.execute<{ team_revision: number }>(
            sql`select team_revision from project where owner_id=${ownerId} and id=${project} for update`,
          )
        ).rows[0];
        if (!row) return 'notFound';
        if (row.team_revision !== expectedRevision) return 'revisionConflict';
        const ids = members.map((m) => m.agentId);
        if (
          ids.length &&
          (
            await tx.execute(
              sql`select id from agent where owner_id=${ownerId} and id in (${sql.join(
                ids.map((id) => sql`${id}::uuid`),
                sql`,`,
              )}) for share`,
            )
          ).rowCount !== ids.length
        )
          return 'notFound';
        await tx.execute(sql`delete from project_agent where project_id=${project} and owner_id=${ownerId}
          and not (agent_id = any(array(select jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb)::uuid)))`);
        await tx.execute(sql`update project_agent set coordinator=false where owner_id=${ownerId} and project_id=${project} and coordinator`);
        for (const m of members)
          await tx.execute(
            sql`insert into project_agent(owner_id,project_id,agent_id,responsibility,coordinator) values(${ownerId},${project},${m.agentId},${m.responsibility},${m.coordinator})
              on conflict (owner_id,project_id,agent_id) do update set responsibility=excluded.responsibility, coordinator=excluded.coordinator`,
          );
        await tx.execute(
          sql`update project set team_revision=team_revision+1,updated_at=now() where owner_id=${ownerId} and id=${project}`,
        );
        return { id: project };
      });
    },
    async library(locale: Locale) {
      const rows = (
        await db.execute<Release>(
          sql`select series,revision,recipe,created_at::text as created,0 as installed from studio_release where owner_id=${ownerId} and withdrawn_at is null order by created_at desc`,
        )
      ).rows;
      const installs = (
        await db.execute<{ series: string; revision: number; count: number }>(
          sql`select series, revision,count(*)::int from studio_install where owner_id=${ownerId} group by series,revision`,
        )
      ).rows;
      return [...rows, ...await catalog(db, locale)].map((r) => ({
        ...r,
        recipe: recipeSchema.parse(r.recipe),
        installed: installs.find((i) => i.series === r.series && i.revision === r.revision)?.count ?? 0,
      }));
    },
    async change(
      actor: string,
      input: StoreAction,
      locale: Locale,
      preference: AgentModel = { provider: 'deterministic' },
    ): Promise<Receipt> {
      const parsed = storeAction.safeParse(input);
      if (!parsed.success) return 'invalid';
      const action = parsed.data;
      return db.transaction(async (tx) => {
        if (!(await lockWorkspaceManager(tx, ownerId, actor))) return 'forbidden';
        const [workspace] = await tx
          .select({ id: workspaces.ownerId })
          .from(workspaces)
          .where(eq(workspaces.ownerId, ownerId))
          .for('no key update');
        if (!workspace) return 'notFound';
        if (action.action === 'publish') {
          const series = action.previous?.series ?? randomUUID();
          const prior = (
            await tx.execute<{ revision: number; kind: string }>(
              sql`select revision,recipe->>'kind' as kind from studio_release where owner_id=${ownerId} and series=${series} and withdrawn_at is null order by revision desc limit 1`,
            )
          ).rows[0];
          if (
            action.previous &&
            (!prior || prior.revision !== action.previous.revision || prior.kind !== action.recipe.kind)
          )
            return 'revisionConflict';
          if (
            (
              await tx.execute(
                sql`select 1 from studio_release where owner_id=${ownerId} and withdrawn_at is null limit 256`,
              )
            ).rows.length >= 256
          )
            return 'busy';
          await tx.execute(
            sql`insert into studio_release(owner_id,series,revision,recipe,published_by) values(${ownerId},${series},${(prior?.revision ?? 0) + 1},${JSON.stringify(action.recipe)}::jsonb,${actor})`,
          );
          return { id: series };
        }
        const { series, revision } = action;
        if (action.action === 'withdraw') {
          const found = await tx.execute(
            sql`update studio_release set withdrawn_at=now() where owner_id=${ownerId} and series=${series} and withdrawn_at is null and ${revision}=(select max(revision) from studio_release where owner_id=${ownerId} and series=${series})`,
          );
          if(!found.rowCount)return 'revisionConflict';
          await tx.execute(sql`update studio_submission set state='withdrawn', removed_at=now(), removed_by=${actor}
            where owner_id=${ownerId} and series=${series} and state in ('pending','approved')`);
          return {id:series};
        }
        const { requestId } = action;
        const prior = (
          await tx.execute<{ series: string; revision: number; id: string }>(
            sql`select series,revision,resource_id as id from studio_install where owner_id=${ownerId} and request_id=${requestId}`,
          )
        ).rows[0];
        if (prior) return prior.series === series && prior.revision === revision ? { id: prior.id } : 'idempotencyConflict';
        const found =
          starterRecipes(locale).find((x) => x.series === series && x.revision === revision) ??
          (
            await tx.execute<{ recipe: unknown }>(
              sql`select recipe from studio_release where owner_id=${ownerId} and series=${series} and revision=${revision} and withdrawn_at is null`,
            )
          ).rows[0] ?? await publishedRecipe(tx,series,revision);
        if (!found) return 'notFound';
        const data = recipeSchema.parse(found.recipe);
        const id = randomUUID();
        if (data.kind === 'agent' || data.kind === 'pack' || data.kind === 'skill') {
          const skills = data.kind === 'pack' ? data.skills : data.kind === 'skill' ? [data] : [];
          if (skills.length && (await tx.$count(workspaceSkills, eq(workspaceSkills.ownerId, ownerId))) + skills.length > skillLimits.catalog)
            return 'busy';
          if (data.kind !== 'skill') {
            const { name, instructions, description, appearance } = data;
            await tx.insert(agents).values({ ownerId, id, name, instructions, description, appearance, ...preference });
          }
          for (const [position, { name, instructions }] of skills.entries()) {
            const skillId = data.kind === 'skill' ? id : randomUUID();
            await tx.insert(workspaceSkills).values({ ownerId, id: skillId });
            await tx.insert(skillRevisions).values({ ownerId, skillId, revision: 1, name, instructions });
            if (data.kind === 'pack')
              await tx.insert(agentSkills).values({ ownerId, agentId: id, skillId, revision: 1, enabled: true, position });
          }
        } else if (data.kind === 'reference') {
          const manual = { url: referenceServers[data.source], transport: 'http', auth: 'none', header: 'x-api-key' };
          const installed = await tx.execute(sql`insert into studio_connector(owner_id,id,name,profile,manual,latitude,longitude)
            select ${ownerId},${id},${data.name},'manual-url',${JSON.stringify(manual)}::jsonb,0,0
            where (select count(*) from studio_connector where owner_id=${ownerId})<32`);
          if (!installed.rowCount) return 'busy';
        } else if (data.kind === 'local') {
          await tx.insert(mcpConnections).values({ ownerId, id, name: data.name, enabled: false });
        } else if (!(await insertConnector(tx, ownerId, id, data))) return 'invalid';
        await tx.execute(
          sql`insert into studio_install(owner_id,request_id,series,revision,resource_id,installed_by) values(${ownerId},${requestId},${series},${revision},${id},${actor})`,
        );
        return { id };
      });
    },
  };
}
