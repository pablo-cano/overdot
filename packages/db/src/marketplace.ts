import { sql } from 'drizzle-orm';
import {
  listingSchema,
  publicIssue,
  recipeSchema,
  reviewAction,
  starterRecipes,
  type ApiError,
  type Locale,
  type Recipe,
  type Release,
  type ReviewAction,
  type Submission,
  type ReviewItem,
} from '@overdot/core';
import { deploymentPolicy } from '@overdot/core/config';
import type { Database } from './database';
import { platformRole } from './platform';
import { lockWorkspaceManager } from './workspace-authority';

type Receipt = { id: string } | ApiError;
const joinVersion = sql`from studio_submission s join studio_release r using(owner_id,series,revision)`;
const published = sql`s.state='approved' and r.withdrawn_at is null`;

async function operator(db: Pick<Database, 'execute'>, actor: string) {
  if (deploymentPolicy().commercial) return (await platformRole(db, actor)) === 'operator';
  const found = await db.execute(sql`select account_id from local_operator where account_id=${actor} for share`);
  return found.rowCount === 1;
}

async function reviewer(db: Pick<Database, 'execute'>, actor: string) {
  if (await operator(db, actor)) return true;
  if (deploymentPolicy().commercial) return false;
  return (
    (await db.execute(sql`select id from studio_reviewer where account_id=${actor} and revoked_at is null for share`))
      .rowCount === 1
  );
}

export async function catalog(db: Database, locale: Locale): Promise<Release[]> {
  const { rows } = await db.execute<Release>(sql`select s.id as series, r.revision,r.recipe,s.listing
    ${joinVersion} where ${published} order by s.reviewed_at desc,s.id`);
  return [
    ...starterRecipes(locale),
    ...rows.map((row) => ({
      series: row.series,
      revision: row.revision,
      recipe: recipeSchema.parse(row.recipe),
      listing: listingSchema.parse(row.listing),
      created: null,
      installed: 0,
    })),
  ];
}

export async function publishedRecipe(db: Pick<Database, 'execute'>, id: string, revision: number) {
  return (
    await db.execute<{ recipe: Recipe }>(
      sql`select r.recipe ${joinVersion} where s.id=${id} and r.revision=${revision} and ${published} for share of s,r`,
    )
  ).rows[0];
}

export function marketplace(db: Database, owner: string, actor: string) {
  const canReview = async () => actor === owner && (await reviewer(db, actor));
  return {
    canReview,
    async reviewers() {
      if (owner !== actor || deploymentPolicy().commercial || !(await operator(db, actor))) return undefined;
      return (
        await db.execute<{ id: string; email: string }>(
          sql`select g.id,u.email from studio_reviewer g join "user" u on g.account_id=u.id where revoked_at is null order by u.email`,
        )
      ).rows;
    },
    async submissions() {
      return db.transaction(async (tx) => {
        if (!(await lockWorkspaceManager(tx, owner, actor))) return [];
        return (
          await tx.execute<Submission>(sql`select distinct on (s.series,s.revision) s.id,s.series,s.revision,s.state,s.note
          ${joinVersion} where s.owner_id=${owner} and r.withdrawn_at is null order by s.series,s.revision,s.submitted_at desc,s.id`)
        ).rows;
      });
    },
    async queue() {
      if (!(await canReview())) return undefined;
      return (
        await db.execute<ReviewItem>(sql`select s.id,s.series,s.revision,s.state,s.note,s.listing,r.recipe,u.email as contact,
        u.email_verified as verified,s.submitted_at as submitted,(s.submitted_by<>${actor} and r.published_by<>${actor} and s.owner_id<>${actor}) as independent
        ${joinVersion} join "user" u on s.submitted_by=u.id
        where s.state in ('pending','approved') and r.withdrawn_at is null
        order by (s.state='pending') desc,s.submitted_at,s.id`)
      ).rows;
    },
    async change(input: ReviewAction): Promise<Receipt> {
      const form = reviewAction.safeParse(input);
      if (!form.success) return 'invalid';
      const action = form.data;
      return db.transaction(async (tx) => {
        if (action.action === 'submit' || action.action === 'retract') {
          if (!(await lockWorkspaceManager(tx, owner, actor))) return 'forbidden';
          await tx.execute(sql`select owner_id from workspace where owner_id=${owner} for no key update`);
          if (action.action === 'retract') {
            const result =
              await tx.execute(sql`update studio_submission set state='withdrawn',removed_at=now(),removed_by=${actor}
              where owner_id=${owner} and id=${action.id} and state in ('pending','approved')`);
            return result.rowCount ? { id: action.id } : 'notFound';
          }
          const { series, revision, listing } = action;
          const source = (
            await tx.execute<{
              recipe: Recipe;
              revision: number;
            }>(sql`select recipe,revision from studio_release where owner_id=${owner}
            and series=${series} and withdrawn_at is null order by revision desc limit 1 for share`)
          ).rows[0];
          if (!source) return 'notFound';
          if (source.revision !== revision) return 'revisionConflict';
          if (publicIssue(recipeSchema.parse(source.recipe), listing)) return 'invalid';
          const recent =
            await tx.execute(sql`select 1 from studio_submission where (owner_id=${owner} or submitted_by=${actor})
            and submitted_at>now()-interval '24 hours' limit 12`);
          if (recent.rows.length >= 12) return 'busy';
          const created = (
            await tx.execute<{
              id: string;
            }>(sql`insert into studio_submission(owner_id,series,revision,submitted_by,listing)
            select ${owner},${series},${revision},${actor},${JSON.stringify(listing)}::jsonb
            where not exists(select 1 from studio_submission where owner_id=${owner} and series=${series} and
              (state='pending' or (state='approved' and revision>=${revision})))
            on conflict do nothing returning id`)
          ).rows[0];
          return created ?? 'revisionConflict';
        }
        if (action.action === 'grantReviewer' || action.action === 'revokeReviewer') {
          if (owner !== actor || deploymentPolicy().commercial || !(await operator(tx, actor))) return 'forbidden';
          if (action.action === 'revokeReviewer') {
            const result = await tx.execute(
              sql`update studio_reviewer set revoked_at=now(),revoked_by=${actor} where id=${action.id} and revoked_at is null`,
            );
            return result.rowCount ? { id: action.id } : 'notFound';
          }
          const target = (
            await tx.execute<{ id: string }>(
              sql`select u.id from "user" u join workspace w on w.owner_id=u.id where w.organization_id is null and lower(u.email)=lower(${action.email}) and u.id<>${actor} limit 2 for share of u`,
            )
          ).rows;
          if (target.length !== 1 || !target[0] || (await operator(tx, target[0].id))) return 'notFound';
          const result = (
            await tx.execute<{ id: string }>(
              sql`insert into studio_reviewer (account_id,granted_by) values (${target[0].id},${actor}) on conflict do nothing returning id`,
            )
          ).rows;
          return result[0] ?? 'revisionConflict';
        }
        if (owner !== actor || !(await reviewer(tx, actor))) return 'forbidden';
        const { id } = action;
        const row = (
          await tx.execute<
            ReviewItem & { owner: string }
          >(sql`select s.state,s.owner_id as owner,s.series,s.revision,s.listing,r.recipe,
          (s.submitted_by<>${actor} and r.published_by<>${actor} and s.owner_id<>${actor}) as independent
          ${joinVersion} where s.id=${id} and r.withdrawn_at is null for update of s,r`)
        ).rows[0];
        if (!row) return 'notFound';
        if (action.action === 'remove') {
          if (row.state !== 'approved') return 'revisionConflict';
          await tx.execute(
            sql`update studio_submission set state='withdrawn',removed_at=now(),removed_by=${actor},note=${action.note} where id=${id}`,
          );
        } else {
          if (!row.independent) return 'forbidden';
          if (row.state !== 'pending') return 'revisionConflict';
          if (action.action === 'approve') {
            if (publicIssue(recipeSchema.parse(row.recipe), listingSchema.parse(row.listing))) return 'invalid';
            await tx.execute(sql`update studio_submission set state='withdrawn',removed_at=now(),removed_by=${actor}
              where owner_id=${row.owner} and series=${row.series} and state='approved'`);
          }
          await tx.execute(sql`update studio_submission set state=${action.action === 'approve' ? 'approved' : 'returned'},reviewed_at=now(),
            reviewed_by=${actor},note=${action.action === 'return' ? action.note : null} where id=${id}`);
        }
        return { id };
      });
    },
  };
}
