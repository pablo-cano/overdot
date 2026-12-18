import { enqueueTask } from './tasks';
import type { ModelPermission } from '@overdot/core';
import { createHash } from 'node:crypto';
import { sql, and, eq } from 'drizzle-orm';
import {
  groundedSuggestion,
  draftLesson,
  lessonAction,
  lessonPanel,
  suitableLesson,
  type LessonAction,
  type ApiError,
  type LessonPanel,
} from '@overdot/core';
import type { Database } from './database';
import { knowledgeEntries, knowledgeRevisions, projects, taskAttempts, tasks } from './schema';
import type { TaskTransaction } from './task-storage';
import { lockWorkspaceManager, workspaceActorAllowed } from './workspace-authority';
import { captureRule } from './practice';
import { skillRepository } from './skills';

async function source(tx: TaskTransaction, owner: string, id: string) {
  const [row] = await tx
    .select({
      id: tasks.id,
      agentId: tasks.agentId,
      locale: tasks.locale,
      project: projects.name,
      projectId: tasks.projectId,
      actor: tasks.initiatorId,
      objective: tasks.objective,
      suggestion: taskAttempts.suggestion,
      reply: taskAttempts.reply,
      attempt: tasks.attemptCount,
    })
    .from(tasks)
    .innerJoin(taskAttempts, and(eq(taskAttempts.taskId, tasks.id), eq(taskAttempts.number, tasks.attemptCount)))
    .leftJoin(projects, and(eq(projects.ownerId, tasks.ownerId), eq(projects.id, tasks.projectId)))
    .where(
      and(
        eq(tasks.ownerId, owner),
        eq(tasks.id, id),
        eq(tasks.state, 'completed'),
        eq(taskAttempts.state, 'completed'),
        sql`task.parent_id is null and task.coding_repository_id is null and task.scheduled_for is null and not exists(select 1 from tool_work where task_id=task.id)`,
      ),
    )
    .for('update', { of: tasks });
  if (!row || !(await workspaceActorAllowed(tx, owner, row.actor))) return;
  return {
    ...row,
    digest: createHash('sha256')
      .update(JSON.stringify({ ...row, suggestion: undefined }))
      .digest('hex'),
  };
}

type Source = NonNullable<Awaited<ReturnType<typeof source>>>;
async function propose(
  tx: TaskTransaction,
  row: Source,
  kind: 'memory' | 'skill',
  correction?: string,
  automatic = false,
) {
  if (kind === 'memory' && !row.projectId) return false;
  const fromAgent = automatic ? groundedSuggestion(row.suggestion, row.objective) : undefined;
  const draft = fromAgent ?? draftLesson({ ...row, project: row.project ?? '', kind, correction, automatic });
  if (!draft) return false;
  return !!(
    await tx.execute(sql`insert into task_lesson(task_id,kind,digest,draft)
 values(${row.id},${fromAgent?.kind ?? kind},${row.digest},${JSON.stringify(draft)}::jsonb)
 on conflict (task_id,kind) do nothing`)
  ).rowCount;
}

export async function suggestCompleted(tx: TaskTransaction, owner: string, id: string) {
  const row = await source(tx, owner, id);
  if (row) {
    await propose(tx, row, 'memory', undefined, true);
    await tx
      .update(taskAttempts)
      .set({ suggestion: null })
      .where(and(eq(taskAttempts.taskId, id), eq(taskAttempts.number, row.attempt)));
  }
}

export async function reviewLesson(
  db: Database,
  owner: string,
  actor: string,
  id: string,
  action: LessonAction,
  permit: ModelPermission = () => false,
): Promise<LessonPanel | ApiError> {
  const parsed = lessonAction.safeParse(action);
  if (!parsed.success) return 'invalid';
  const form = parsed.data;
  return db.transaction(async (tx) => {
    if (!(await lockWorkspaceManager(tx, owner, actor))) return 'forbidden';
    const row = await source(tx, owner, id);
    if (!row) return 'notFound';
    const skills = skillRepository(tx, owner);
    if (form.action === 'rehearse') {
      if (!suitableLesson([form.title, form.body, form.prompt].join(' '))) return 'invalid';
      const [lesson] = (
        await tx.execute<{ rehearsal: string | null; request: string | null }>(
          sql`select l.rehearsal,t.request_id request from task_lesson l left join task t on t.id=l.rehearsal where l.task_id=${id} and l.kind='skill' and l.revision=${form.revision} and l.digest=${row.digest} and l.decided_at is null for update of l`,
        )
      ).rows;
      if (!lesson) return 'revisionConflict';
      if (lesson.request !== form.request) {
        if (
          (await tx.execute(sql`select id from task where owner_id=${owner} and request_id=${form.request}`))
            .rowCount
        )
          return 'idempotencyConflict';
        const result = await enqueueTask(
          tx,
          owner,
          {
            requestId: form.request,
            objective: form.prompt,
            locale: row.locale,
            agentId: row.agentId,
            initiatorId: owner === actor ? undefined : actor,
          },
          permit,
          {
            trial: { skillId: form.request, revision: 1, name: form.title, instructions: form.body },
            toolLimit: 1,
            maxChildren: 0,
          },
        );
        if ('error' in result) return result.error;
        await tx.execute(sql`update task set lesson_source=${id} where id=${result.id} and owner_id=${owner}`);
        await tx.execute(sql`update task_lesson set rehearsal=${result.id} where task_id=${id} and kind='skill'`);
      }
    } else if (form.action === 'suggest') {
      if (!(await propose(tx, row, form.kind, form.correction))) return 'invalid';
      if (form.correction) await captureRule(tx, id, 'task', form.correction);
    } else if (form.action !== 'list') {
      const key = sql`task_id=${id} and kind=${form.kind} and revision=${form.revision} and digest=${row.digest} and decided_at is null`;
      if (!(await tx.execute(sql`select 1 from task_lesson where ${key} for update`)).rowCount)
        return 'revisionConflict';
      let target: string | null = null;
      if (form.action === 'approve') {
        if (!suitableLesson(form.title + ' ' + form.body)) return 'invalid';
        await tx.execute(sql`select owner_id from workspace where owner_id=${owner} for no key update`);
        const { replace, title, body } = form;
        if (form.kind === 'skill') {
          const definition = { name: title, instructions: body };
          const duplicate = (await skills.list()).find((s) => s.instructions === body);
          if (duplicate && replace && duplicate.skillId !== replace.id) return 'revisionConflict';
          const saved =
            duplicate ??
            (replace
              ? await skills.revise(actor, replace.id, { ...definition, expectedRevision: replace.version })
              : await skills.create(actor, definition));
          if (typeof saved === 'string') return saved;
          target = saved.skillId;
        } else {
          if (!row.projectId) return 'invalid';
          const scope = and(eq(knowledgeEntries.ownerId, owner), eq(knowledgeEntries.projectId, row.projectId));
          const [duplicate] = await tx
            .select({ id: knowledgeEntries.id })
            .from(knowledgeEntries)
            .where(and(scope, eq(knowledgeEntries.body, body)))
            .limit(1);
          const fields = {
            title,
            body,
            kind: 'memory' as const,
            source: 'overdot:task:' + id + '#' + row.attempt,
          };
          if (replace) {
            const filter = and(
              scope,
              eq(knowledgeEntries.id, replace.id),
              eq(knowledgeEntries.version, replace.version),
            );
            const [old] = await tx.select().from(knowledgeEntries).where(filter).for('update');
            if (!old || old.kind === 'document' || (duplicate && duplicate.id !== replace.id))
              return 'revisionConflict';
            await tx.insert(knowledgeRevisions).values({
              entryId: old.id,
              kind: old.kind,
              title: old.title,
              body: old.body,
              source: old.source,
              recordedAt: old.updatedAt,
              version: old.version,
            });
            await tx
              .update(knowledgeEntries)
              .set({ ...fields, kind: old.kind, version: old.version + 1, updatedAt: sql`clock_timestamp()` })
              .where(filter);
            target = old.id;
          } else if (duplicate) target = duplicate.id;
          else {
            const [created] = await tx
              .insert(knowledgeEntries)
              .values({ ...fields, ownerId: owner, projectId: row.projectId })
              .returning({ id: knowledgeEntries.id });
            target = created!.id;
          }
        }
      }
      await tx.execute(
        sql`update task_lesson set reviewer=${actor},target=${target},draft=null,decided_at=now(),revision=revision+1 where ${key}`,
      );
    }
    const { rows: lessons } =
      await tx.execute(sql`select kind,revision,rehearsal,case when target is not null then 'approved' when decided_at is not null then 'dismissed' else 'pending' end as state,
    coalesce(draft->>'evidence','') as evidence,coalesce(draft->>'title','') as title,coalesce(draft->>'body','') as body from task_lesson where task_id=${id} order by kind`);
    const { rows: notes } = await tx.execute(
      sql`select 'memory' as kind,id,title,version from knowledge_entry where owner_id=${owner} and project_id=${row.projectId} and kind<>'document' order by updated_at desc limit 64`,
    );
    const options = [
      ...notes,
      ...(await skills.list()).map((s) => ({ kind: 'skill', id: s.skillId, title: s.name, version: s.revision })),
    ];
    return lessonPanel.parse({ lessons, options });
  });
}
