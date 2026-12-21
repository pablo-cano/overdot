import { receiptView, type SourceReceipt } from './knowledge';
import { canonicalResearchUrl } from '@overdot/core';
import type { ContextGraph, ContextNode, MapFocus, MapRelation } from '@overdot/core';
import { and, desc, eq, inArray, or, sql, type SQL } from 'drizzle-orm';
import { visibleArtifact } from './artifacts';
import type { Database } from './database';
import { agents, artifacts, conversations, knowledgeEntries, projects, tasks } from './schema';

export type { ContextGraph, ContextNode, MapFocus, MapRelation } from '@overdot/core';

type Skill = { skillId: string; revision: number; name: string };
type Receipt = {
  attachments: string[];
  skills: Skill[];
  recalled: SourceReceipt[] | null;
  saved: string | null;
  sources: string[];
};
const skillNames = (column: SQL) => sql<Skill[]>`coalesce((select jsonb_agg(jsonb_build_object(
    'skillId',s->>'skillId','name',s->>'name','revision',s->'revision'))
  from jsonb_array_elements(${column}) s), '[]'::jsonb)`;
const retrievedUrls = (column: SQL) => sql<string[]>`coalesce((select jsonb_agg(s->>'url')
  from jsonb_array_elements(${column}) s where s->>'state'='retrieved' and s->'content'->>'sha256' is not null), '[]'::jsonb)`;
const windowSize = 32;

export async function contextMap(
  db: Database,
  ownerId: string,
  options: { focus?: MapFocus; files: boolean; manage: boolean },
): Promise<ContextGraph | undefined> {
  const { focus } = options;
  return db.transaction(async (tx) => {
    let project = focus?.kind === 'project' ? focus.id : undefined;
    let agent = focus?.kind === 'agent' ? focus.id : undefined;
    if (focus?.kind === 'chat' || focus?.kind === 'task') {
      const table = focus.kind === 'chat' ? conversations : tasks;
      const [work] = await tx.select({ project: table.projectId, agent: table.agentId }).from(table)
        .where(and(eq(table.ownerId, ownerId), eq(table.id, focus.id)));
      if (!work) return;
      if (work.project) project = work.project;
      else agent = work.agent;
    }
    const scoped = (table: typeof conversations | typeof tasks) => and(
      eq(table.ownerId, ownerId), project ? eq(table.projectId, project) : undefined,
      agent ? eq(table.agentId, agent) : undefined,
    );
    const threads = await tx.select({
      id: conversations.id, title: conversations.title, project: conversations.projectId, agent: conversations.agentId,
      receipts: sql<Receipt[]>`coalesce((select jsonb_agg(items) from (
        select ct.attachment_ids as attachments, ${skillNames(sql`ct.skill_snapshot`)} as skills, ${receiptView(sql`ct.recall`,'ct')} as recalled,
          w.knowledge_id as saved, ${retrievedUrls(sql`w.evidence->'sources'`)} as sources
        from conversation_turn ct left join web_search w on w.turn_id=ct.id and w.owner_id=${ownerId}
        where ct.conversation_id=conversation.id order by ct.created_at desc,ct.id limit 8
      ) items),'[]'::jsonb)`,
    }).from(conversations).where(scoped(conversations))
      .orderBy(desc(sql`${conversations.id} is not distinct from ${focus?.kind === 'chat' ? focus.id : null}::uuid`),
        desc(conversations.updatedAt), desc(conversations.id)).limit(windowSize);
    const jobs = await tx.select({
      id: tasks.id, title: tasks.title, project: tasks.projectId, agent: tasks.agentId,
      chat: tasks.conversationId, parent: tasks.parentId, attachments: tasks.attachmentIds,
      skills: skillNames(sql`${tasks.skills}`),
      recalled: sql<Receipt['recalled']>`(select ${receiptView(sql`task_attempt.recall`,'job')} from task_attempt where task_id=task.id and number=task.attempt_count)`,
      saved: sql<string | null>`coalesce(${tasks.researchKnowledgeId}, (select knowledge_id from web_search where task_id=task.id and owner_id=${ownerId}))`,
      sources: retrievedUrls(sql`coalesce((select evidence->'sources' from web_search where task_id=task.id and owner_id=${ownerId}),${tasks.researchLedger})`),
    }).from(tasks).where(scoped(tasks))
      .orderBy(desc(sql`${tasks.id} is not distinct from ${focus?.kind === 'task' ? focus.id : null}::uuid`),
        desc(tasks.createdAt), desc(tasks.id)).limit(windowSize);

    const work = [...threads, ...jobs];
    const projectIds = work.flatMap((item) => item.project ? [item.project] : []);
    const roster = sql`select project_id from project_agent where owner_id=${ownerId} and agent_id=${agent ?? null}`;
    const groups = await tx.select({ id: projects.id, title: projects.name }).from(projects).where(and(
      eq(projects.ownerId, ownerId), project ? eq(projects.id, project) : undefined,
      agent ? or(inArray(projects.id, projectIds), sql`${projects.id} in (${roster})`) : undefined,
    )).orderBy(desc(projects.updatedAt), desc(projects.id)).limit(64);
    const members = groups.length ? (await tx.execute<{ project: string; agent: string; lead: boolean }>(sql`
      select project_id as project, agent_id as agent, coordinator as lead from project_agent
      where owner_id=${ownerId} and project_id in (${sql.join(groups.map(({ id }) => sql`${id}`), sql`,`)})
      ${agent ? sql`and agent_id=${agent}` : sql.empty()} order by coordinator desc, project_id, agent_id`)).rows : [];
    const people = await tx.select({
      id: agents.id, title: agents.name, appearance: agents.appearance,
      skills: sql<Skill[]>`coalesce((select jsonb_agg(jsonb_build_object('skillId',a.skill_id,'revision',a.revision,'name',r.name) order by a.position)
        from agent_skill a join skill_revision r using(owner_id,skill_id,revision)
        where a.owner_id=agent.owner_id and a.agent_id=agent.id and a.enabled),'[]'::jsonb)`,
    }).from(agents).where(and(eq(agents.ownerId, ownerId), agent ? eq(agents.id, agent) : undefined,
      project ? inArray(agents.id, [...members, ...work].map((item) => item.agent)) : undefined,
    )).orderBy(desc(agents.createdAt), agents.id).limit(96);

    const nodes = new Map<string, ContextNode>();
    const links = new Map<string, ContextGraph['links'][number]>();
    function add(node: ContextNode) {
      nodes.set(node.key, node);
      return node.key;
    }
    function link(from: string, to: string, relation: MapRelation) {
      links.set(JSON.stringify([from, to, relation]), { from, to, relation });
    }
    function skills(from: string, list: Skill[], relation: 'active' | 'snapshot') {
      for (const { skillId, revision, name } of list) {
        const key = add({ key: `skill:${skillId}:${revision}`, kind: 'skill', title: name, version: revision });
        link(from, key, relation);
      }
    }
    function source(from: string, value: string, relation: 'reference' | 'retrieved') {
      const url = canonicalResearchUrl(value);
      if (!url) return;
      const key = add({ key: 'source:' + url, kind: 'source', title: new URL(url).hostname, ref: url });
      link(from, key, relation);
    }
    const noteIds = new Set<string>();
    const fileIds = new Set<string>();
    function receipt(from: string, item: Receipt, projectId:string|null) {
      skills(from, item.skills, 'snapshot');
      for (const ref of item.recalled ?? []) {
        if(!ref.id || !ref.version || !ref.title)continue;
        if(projectId && ref.status!=='rule'){
          const key=add({key:`memory:${ref.id}:${ref.version}`,kind:'memory',title:ref.title,ref:ref.id,version:ref.version,projectId});
          link('project:'+projectId,key,'project');
        }
        noteIds.add(ref.id);
        link(from, `memory:${ref.id}:${ref.version}`, 'recall');
      }
      if (item.saved) noteIds.add(item.saved);
      for (const id of item.attachments) {
        fileIds.add(id);
        link(from, 'file:' + id, 'input');
      }
      for (const url of item.sources) source(from, url, 'retrieved');
    }

    for (const group of groups) add({ key: 'project:' + group.id, kind: 'project', ref: group.id, title: group.title });
    for (const person of people) {
      const key = add({ key: 'agent:' + person.id, kind: 'agent', title: person.title, ref: person.id, appearance: person.appearance });
      skills(key, person.skills, 'active');
    }
    for (const m of members) link('project:' + m.project, 'agent:' + m.agent, m.lead ? 'lead' : 'member');
    for (const item of work) {
      const kind = 'receipts' in item ? 'chat' : 'task';
      const key = add({ key: kind + ':' + item.id, kind, ref: item.id, title: item.title });
      link('agent:' + item.agent, key, 'agent');
      if (item.project) link('project:' + item.project, key, 'project');
      if ('receipts' in item) {
        for (const part of item.receipts) receipt(key, part,item.project);
      } else {
        receipt(key, item,item.project);
        if (item.chat) link('chat:' + item.chat, key, 'handoff');
        if (item.parent) link('task:' + item.parent, key, 'child');
      }
    }
    const notes = await tx.select({
      id: knowledgeEntries.id, title: knowledgeEntries.title, version: knowledgeEntries.version,
      project: knowledgeEntries.projectId, source: knowledgeEntries.source,
    }).from(knowledgeEntries).where(and(eq(knowledgeEntries.ownerId, ownerId),
      project ? eq(knowledgeEntries.projectId, project) : undefined,
      agent ? and(inArray(knowledgeEntries.projectId, projectIds), inArray(knowledgeEntries.id, [...noteIds])) : undefined,
    )).orderBy(desc(knowledgeEntries.updatedAt), desc(knowledgeEntries.id)).limit(64);
    const entries = new Map<string, string>();
    for (const note of notes) {
      const key = add({ key: `memory:${note.id}:${note.version}`, kind: 'memory', ref: note.id, projectId: note.project,
        title: note.title, version: note.version });
      entries.set(note.id, key);
      link('project:' + note.project, key, 'project');
      source(key, note.source, 'reference');
    }
    for (const item of work) {
      for (const part of 'receipts' in item ? item.receipts : [item]) {
        const saved = part.saved && entries.get(part.saved);
        if (saved) link(('receipts' in item ? 'chat:' : 'task:') + item.id, saved, 'saved');
      }
    }
    if (options.manage) {
      const rules = await tx.execute<{ id: string; title: string; version: number; project: string | null; agent: string | null }>(sql`
        select id, title, version, project_id as project, agent_id as agent from memory_rule
        where owner_id=${ownerId} and body is not null
        ${project ? sql`and project_id=${project}` : agent ? sql`and agent_id=${agent}` : sql.empty()}
        order by changed_at desc,id limit 64`);
      for (const rule of rules.rows) {
        const key = add({ key: `memory:${rule.id}:${rule.version}`, kind: 'memory', title: rule.title, version: rule.version });
        if (rule.project) link('project:' + rule.project, key, 'project');
        if (rule.agent) link('agent:' + rule.agent, key, 'agent');
      }
    }
    if (options.files) {
      const files = await tx.select({
        id: artifacts.id, title: artifacts.filename, project: artifacts.projectId,
        task: artifacts.taskId, chat: artifacts.conversationId, origin: artifacts.origin,
      }).from(artifacts).where(and(eq(artifacts.ownerId, ownerId), visibleArtifact,
        project ? eq(artifacts.projectId, project) : undefined,
        agent ? or(inArray(artifacts.taskId, jobs.map((job) => job.id)),
          inArray(artifacts.conversationId, threads.map((thread) => thread.id)), inArray(artifacts.id, [...fileIds])) : undefined,
      )).orderBy(desc(artifacts.createdAt), artifacts.id).limit(64);
      for (const file of files) {
        const key = add({ key: 'file:' + file.id, kind: 'file', title: file.title, ref: file.id });
        if (file.task) link('task:' + file.task, key, 'output');
        else if (file.chat) link('chat:' + file.chat, key, file.origin === 'generated' ? 'output' : 'upload');
        if (file.project) link('project:' + file.project, key, 'project');
      }
    }
    const connections = [...links.values()].filter(({ from, to }) => nodes.has(from) && nodes.has(to));
    const roots = new Map<string, number>();
    for (const { from } of connections) {
      if (from.startsWith('project:') || from.startsWith('agent:')) roots.set(from, (roots.get(from) ?? 0) + 1);
    }
    const busiest = [...roots].sort((a, b) => b[1] - a[1])[0];
    const initial = focus ? focus.kind + ':' + focus.id : busiest?.[0] ?? nodes.keys().next().value;
    if (!initial || !nodes.has(initial)) return;
    return { initial, nodes: [...nodes.values()], links: connections };
  }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
}
