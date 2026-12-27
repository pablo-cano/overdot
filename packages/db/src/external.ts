import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import {
  openAPI,
  flowAction,
  operations,
  promptSchema,
  type Grant,
  type Operation,
  type KeyChange,
  type ModelPermission,
} from '@overdot/core';
import type { Database } from './database';
import type { TaskTransaction } from './task-storage';
import { lockWorkspaceManager } from './workspace-authority';
import { enqueueTask, taskRepository } from './tasks';
import { currentVote, startFlow } from './flows';
import { artifactRepository } from './artifacts';
import type { ArtifactStore } from '@overdot/core';

const hash = (value: string) => createHash('sha256').update(value).digest('hex');
type App = {
  id: string;
  label: string;
  owner: string;
  actor: string;
  grants: Grant[];
  reset: number;
  calls: number;
};
const perMinute = 60;
export async function apps(db: Database, owner: string, actor: string, change?: KeyChange) {
  return db.transaction(async (tx) => {
    if (!(await lockWorkspaceManager(tx, owner, actor))) return;
    let token: string | undefined;
    if (change) {
      token = change.action === 'revoke' ? undefined : 'od1_' + randomBytes(32).toString('hex');
      const [key] = (
        await tx.execute<{ id: string }>(
          change.action === 'issue'
            ? sql`insert into external_app(owner_id,actor,label,digest,grants,expires)
   values(${owner},${actor},${change.label},${hash(token!)},${JSON.stringify([...new Set(change.grants)])}::jsonb,now()+${change.days}*interval '1 day') returning id`
            : sql`update external_app set digest=${token ? hash(token) : null},revoked=${token ? sql`null` : sql`now()`} where owner_id=${owner} and actor=${actor} and id=${change.id} and revoked is null and (${!token} or expires>now()) returning id`,
        )
      ).rows;
      if (!key) return;
      await audit(tx, key.id, change.action, 200);
    }
    const keys = (
      await tx.execute<{ id: string; label: string; grants: Grant[]; expires: string; active: boolean }>(
        sql`select id,label,grants,expires::text,expires>now() active from external_app where owner_id=${owner} and actor=${actor} and revoked is null order by expires desc`,
      )
    ).rows;
    const log = (
      await tx.execute<{ id: string; label: string; operation: string; status: number; at: string }>(
        sql`select l.id::text,a.label,l.operation,l.status,l.at::text from external_audit l join external_app a on a.id=l.app where a.owner_id=${owner} and a.actor=${actor} order by l.id desc limit 24`,
      )
    ).rows;
    return { keys, log, token };
  });
}
const audit = (tx: TaskTransaction, app: string, name: string, status: number) =>
  tx.execute(sql`insert into external_audit(app,operation,status) values(${app},${name},${status})`);
const fail = (status: number, error: string) => ({ status, data: { error } });
const gone = () => fail(404, 'notFound');
const ok = (data: unknown) => ({ status: 200, data });
type Options = { permit: (owner: string) => Promise<ModelPermission>; store?: ArtifactStore };
export async function externalCall(
  db: Database,
  options: Options,
  token: string,
  name: Operation,
  args: unknown,
  nonce?: string,
) {
  if (!/^od1_[a-f0-9]{64}$/.test(token)) return fail(401, 'unauthenticated');
  const digest = hash(token);
  return db.transaction(async (tx) => {
    const [app] = (
      await tx.execute<App>(sql`update external_app set calls=case when window_at<=now()-interval '1 minute' then 1 else least(61,calls+1) end,
    window_at=case when window_at<=now()-interval '1 minute' then now() else window_at end
    where digest=${digest} and revoked is null and expires>clock_timestamp() returning id,label,owner_id as owner,actor,grants,calls,(ceil(extract(epoch from window_at))+60)::float8 as reset`)
    ).rows;
    if (!app) return fail(401, 'unauthenticated');
    const op = operations[name];
    const finish = async (result: ReturnType<typeof ok>) => {
      await audit(tx, app.id, name, result.status);
      return {
        ...result,
        headers: {
          'x-ratelimit-limit': String(perMinute),
          'x-ratelimit-remaining': String(Math.max(0, perMinute - app.calls)),
          'x-ratelimit-reset': String(app.reset),
          ...(result.status === 429 && {
            'retry-after': String(Math.max(1, Number(app.reset) - Math.floor(Date.now() / 1000))),
          }),
        },
      };
    };
    if (app.calls > perMinute) return finish(fail(429, 'rateLimited'));
    if (
      !(await lockWorkspaceManager(tx, app.owner, app.actor)) ||
      (op.scope && !app.grants.includes(op.scope))
    )
      return finish(fail(403, 'forbidden'));
    const parsed = op.input.safeParse(args);
    if (
      !parsed.success ||
      (op.write && (!nonce || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(nonce)))
    )
      return finish(fail(400, 'invalid'));
    const fingerprint = hash(JSON.stringify([name, parsed.data]));
    if (op.write) {
      const [prior] = (
        await tx.execute<{ digest: string; resource: string }>(
          sql`select digest,resource from external_action where app=${app.id} and nonce=${nonce}`,
        )
      ).rows;
      if (prior)
        return finish(
          prior.digest === fingerprint ? ok({ id: prior.resource }) : fail(409, 'idempotencyConflict'),
        );
    }
    try {
      const result = await tx.transaction(async (nested) => {
        const value = await dispatch(nested, app, name, parsed.data, options);
        if (value.status !== 200) return value;
        const data = op.output.parse(value.data);
        if (op.write && 'id' in data)
          await nested.execute(
            sql`insert into external_action(app,nonce,operation,digest,resource) values(${app.id},${nonce},${name},${fingerprint},${data.id})`,
          );
        return ok(data);
      });
      return finish(result);
    } catch {
      return finish(fail(500, 'unexpected'));
    }
  });
}
type Call = { [K in Operation]: { name: K; input: import('@overdot/core').Input<K> } }[Operation];
async function dispatch(
  tx: TaskTransaction,
  app: App,
  name: Operation,
  input: Call['input'],
  options: Options,
) {
  const { owner, actor } = app;
  const db = tx as unknown as Database;
  const call = { name, input } as Call;
  const id = 'id' in input ? input.id : undefined;
  const mine = sql`select resource from external_action where app=${app.id} and operation='create_task' union select w.current_task from work_chain w join external_action e on e.resource=w.id where e.app=${app.id} and e.operation in ('start_workflow','run_blueprint') and w.owner_id=${owner} union select jsonb_array_elements_text(w.history)::uuid from work_chain w join external_action e on e.resource=w.id where e.app=${app.id} and e.operation in ('start_workflow','run_blueprint') and w.owner_id=${owner}`;
  switch (call.name) {
    case 'capabilities':
      return ok({ version: 'v1', application: app.label, grants: app.grants, perMinute });
    case 'list_agents':
    case 'list_projects':
    case 'list_blueprints': {
      const source =
        call.name === 'list_blueprints'
          ? sql`(select distinct on(id) id,definition->>'name' as name,revision,jsonb_array_length(definition->'steps') steps from workflow_blueprint where owner_id=${owner} and not archived order by id,revision desc) x`
          : sql`(select id,name from ${call.name === 'list_agents' ? sql`agent` : sql`project`} where owner_id=${owner}) x`;
      const { rows } = await tx.execute<{ id: string }>(
        sql`select * from ${source} where id>coalesce(${call.input.after ?? null}::uuid,'00000000-0000-0000-0000-000000000000') order by id limit 26`,
      );
      return ok({ items: rows.slice(0, 25), next: rows.length > 25 ? rows[24]!.id : null });
    }
    case 'create_task': {
      const { agentId, objective, projectId } = call.input;
      if (!promptSchema.safeParse(objective).success) return fail(400, 'invalid');
      const created = await enqueueTask(
        tx,
        owner,
        {
          requestId: randomUUID(),
          initiatorId: actor === owner ? undefined : actor,
          locale: 'en',
          agentId,
          objective,
          project: projectId ? { projectId, includeKnowledge: false } : undefined,
        },
        await options.permit(owner),
        { isolated: true, maxChildren: 0, toolLimit: 1 },
      );
      return 'error' in created ? fail(409, created.error) : ok({ id: created.id });
    }
    case 'start_workflow':
    case 'run_blueprint': {
      const key = randomUUID();
      const data = flowAction.safeParse(
        call.name === 'start_workflow'
          ? {
              action: 'chain',
              quorum: call.input.quorum,
              agent: call.input.steps[0]!.agentId,
              id: key,
              steps: call.input.steps.map((s, i) => ({
                prompt: s.prompt,
                executor: s.agentId,
                review: i > 0,
              })),
            }
          : { ...call.input, action: 'useBlueprint', template: id, id: key, confirm: true },
      );
      if (!data.success) return fail(400, 'invalid');
      const result = await startFlow(db, owner, data.data, 'en', await options.permit(owner), actor);
      return typeof result === 'string' ? fail(409, result) : ok(result);
    }
    case 'get_workflow_status': {
      const [run] = (
        await tx.execute(
          sql`select w.id,w.status state,w.current_task "taskId",w.position+1 step,w.revision from work_chain w join external_action e on e.resource=w.id where e.app=${app.id} and e.operation in ('start_workflow','run_blueprint') and w.owner_id=${owner} and w.id=${id}`,
        )
      ).rows;
      return run ? ok(run) : gone();
    }
    case 'upload_document': {
      const { projectId, text } = call.input;
      if (!options.store) return fail(409, 'storageUnavailable');
      const file = await artifactRepository(tx, owner, options.store).create(
        { origin: 'upload', projectId, uploaderId: actor },
        { format: 'text', filename: 'document.txt', bytes: Buffer.from(text), excerpt: text.slice(0, 1500) },
      );
      return typeof file === 'string' ? fail(409, file) : ok({ id: file.id });
    }
    case 'get_document_evidence': {
      if (
        !(
          await tx.execute(
            sql`select from external_action where app=${app.id} and operation='upload_document' and resource=${id}`,
          )
        ).rowCount
      )
        return gone();
      const file = await artifactRepository(tx, owner, options.store).read(call.input.id);
      return file
        ? ok({ id, sha256: file.metadata.sha256, text: Buffer.from(file.bytes).toString() })
        : gone();
    }
    case 'get_usage': {
      const [usage] = (
        await tx.execute(sql`select coalesce(sum(a.model_requests),0)::int requests,
   case when bool_or(a.model_requests>0 and (a.usage->>'inputTokens' is null or a.usage->>'outputTokens' is null)) then null else coalesce(sum((a.usage->>'inputTokens')::numeric+(a.usage->>'outputTokens')::numeric),0)::float8 end tokens
   from task_attempt a join task t on t.id=a.task_id where t.owner_id=${owner} and t.id in (${mine})`)
      ).rows;
      return ok({ ...usage, perMinute, remaining: perMinute - app.calls });
    }
    default: {
      const [task] = (
        await tx.execute<{ id: string; state: string; reply: string | null; pages: unknown }>(
          sql`select t.id,t.state,a.reply,a.document_pages pages from task t left join task_attempt a on a.task_id=t.id and a.number=t.attempt_count where t.owner_id=${owner} and t.id=${id} and t.id in (${mine})`,
        )
      ).rows;
      if (!task) return gone();
      if (call.name === 'cancel_task')
        return (await taskRepository(db, owner).cancel(task.id)) ? ok({ id }) : gone();
      if (call.name === 'events') {
        const { rows } = await tx.execute<{ id: number }>(
          sql`select id,kind,created_at::text at from task_event where task_id=${id} and id>${Number(call.input.after ?? 0)} order by id limit 50`,
        );
        return ok({ items: rows, next: rows.length ? String(rows.at(-1)!.id) : null });
      }
      return ok({
        id,
        state: task.state,
        ...(call.name === 'get_task_result' && {
          result: task.state === 'completed' ? task.reply : null,
          evidence: task.state === 'completed' ? [task.id] : [],
        }),
      });
    }
  }
}

export async function v1(
  db: Database,
  options: Options,
  request: Request,
  read: (req: Request) => Promise<unknown>,
) {
  const url = new URL(request.url);
  if (url.pathname === '/api/v1/openapi.json' && request.method === 'GET') return ok(openAPI());
  const token = request.headers.get('authorization')?.match(/^Bearer (od1_[a-f0-9]{64})$/i)?.[1];
  if (!token) return fail(401, 'unauthenticated');
  for (const name of Object.keys(operations) as Operation[]) {
    const op = operations[name];
    if (request.method !== (op.write ? 'POST' : 'GET')) continue;
    const match = url.pathname.match(new RegExp('^/api/v1/' + op.path.replace('{id}', '([^/]+)') + '$'));
    if (!match) continue;
    const data = op.write ? await read(request) : Object.fromEntries(url.searchParams);
    if (
      !data ||
      typeof data !== 'object' ||
      Array.isArray(data) ||
      (match[1] && 'id' in data) ||
      (op.write && url.search)
    )
      return fail(400, 'invalid');
    return externalCall(
      db,
      options,
      token,
      name,
      { ...data, ...(match[1] ? { id: match[1] } : {}) },
      request.headers.get('idempotency-key') ?? undefined,
    );
  }
  return gone();
}

export async function streamStatus(db: Database, request: Request) {
  const match = new URL(request.url).pathname.match(/^\/api\/v1\/(tasks|workflows)\/([^/]+)$/);
  const token = request.headers.get('authorization')?.match(/^Bearer (od1_[a-f0-9]{64})$/i)?.[1];
  if (!match || !token) return gone();
  const workflow = match[1] === 'workflows';
  const name = workflow ? 'get_workflow_status' : 'get_task';
  const input = operations[name].input.safeParse({ id: match[2] });
  if (!input.success) return gone();
  return db.transaction(async (tx) => {
    const [app] = (
      await tx.execute<App>(sql`select id,owner_id as owner,actor,grants from external_app
      where digest=${hash(token)} and revoked is null and expires>clock_timestamp() for share`)
    ).rows;
    if (
      !app ||
      !app.grants.includes(operations[name].scope!) ||
      !(await lockWorkspaceManager(tx, app.owner, app.actor))
    )
      return gone();
    const snapshot = await dispatch(tx, app, name, input.data, { permit: async () => () => false });
    if (snapshot.status !== 200) return snapshot;
    const [info] = (
      await tx.execute(
        workflow
          ? sql`select w.quorum,w.held,w.escalated_by is not null escalated,
      (select count(*)::int from workflow_vote v where v.chain_id=w.id and v.revision=w.revision and v.approved and ${currentVote}) votes
      from work_chain w where w.owner_id=${app.owner} and w.id=${input.data.id}`
          : sql`select attempt_count attempt from task where id=${input.data.id} and owner_id=${app.owner}`,
      )
    ).rows;
    return ok({ ...(snapshot.data as object), ...info });
  });
}

export async function platformActivity(db: Database, owner: string, actor: string) {
  return db.transaction(async (tx) => {
    if (!(await lockWorkspaceManager(tx, owner, actor))) return;
    const calls = (
      await tx.execute<{
        id: string;
        label: string;
        calls: number;
        errors: number;
        at: string;
        last: string;
        status: number;
      }>(sql`select a.id,a.label,count(*)::int calls,count(*) filter(where l.status>=400)::int errors,(max(l.at) at time zone 'UTC')::text as at,(array_agg(l.operation order by l.id desc))[1] last,(array_agg(l.status order by l.id desc))[1] status
   from external_app a join external_audit l on l.app=a.id where a.owner_id=${owner} and a.actor=${actor} and l.at>now()-interval '24 hours' group by a.id order by max(l.at) desc limit 24`)
    ).rows;
    const devices = (
      await tx.execute<{
        id: string;
        label: string;
        state: 'running' | 'waiting' | 'done' | 'stopped';
        flow: string;
        task: string;
      }>(
        sql`select j.id,d.label,j.chain_id flow,j.task_id task,case when j.finished is not null then case when j.result is not null then 'done' else 'stopped' end when j.claimed is null then 'waiting' else 'running' end state from device_review j join paired_device d on d.id=j.device and d.owner_id=j.owner_id where j.owner_id=${owner} order by j.finished is null desc,j.created_at desc limit 12`,
      )
    ).rows;
    return { calls, devices };
  });
}
