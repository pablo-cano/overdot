import { createHash } from 'node:crypto';
import { reportFormat, reportLimits, reportMetadata, type ReportFormat } from '@overdot/core';
import { and, asc, count, eq, isNull } from 'drizzle-orm';
import type { Database } from './database';
import { searchForTask } from './discovery';
import { renderReport } from './report-content';
import { researchSnapshots } from './research';
import { reportObjects, taskAttempts, taskReports, tasks, workspaces } from './schema';

const digest = (body: string) => createHash('sha256').update(body, 'utf8').digest('hex');
const metadata = { id: taskReports.id, taskId: taskReports.taskId, attempt: taskReports.attempt, format: taskReports.format, bytes: taskReports.bytes, sha256: taskReports.sha256, createdAt: taskReports.createdAt };
const toMetadata = ({ id, taskId, attempt, format, bytes, sha256, createdAt }: Omit<typeof taskReports.$inferSelect, 'ownerId'>) => reportMetadata.parse({ id, taskId, attempt, format, bytes, sha256, createdAt: createdAt.toISOString() });

export function taskReportRepository(db: Database, ownerId: string) {
  const own = eq(taskReports.ownerId, ownerId);
  return {
    async list(taskId: string) {
      const [task] = await db.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.ownerId, ownerId), eq(tasks.id, taskId)));
      if (!task) return undefined;
      return (await db.select(metadata).from(taskReports).where(and(own, eq(taskReports.taskId, taskId))).orderBy(asc(taskReports.format))).map(toMetadata);
    },
    async create(taskId: string, value: ReportFormat) {
      const format = reportFormat.parse(value);
      return db.transaction(async (tx) => {
        const [owner] = await tx.select({ id: workspaces.ownerId }).from(workspaces).where(eq(workspaces.ownerId, ownerId)).for('no key update');
        if (!owner) return 'notFound' as const;
        const [task] = await tx.select({ taskId: tasks.id, state: tasks.state, title: tasks.title, attempt: taskAttempts.number, reply: taskAttempts.reply, attemptState: taskAttempts.state,
          urls: tasks.researchUrls, ledger: tasks.researchLedger,
        }).from(tasks).innerJoin(taskAttempts, and(eq(taskAttempts.taskId, tasks.id), eq(taskAttempts.number, tasks.attemptCount)))
          .where(and(eq(tasks.ownerId, ownerId), eq(tasks.id, taskId), isNull(tasks.codingRepositoryId)));
        if (!task || task.state !== 'completed' || task.attemptState !== 'completed' || !task.reply) return 'notFound' as const;
        const [existing] = await tx.select(metadata).from(taskReports).where(and(own, eq(taskReports.taskId, taskId), eq(taskReports.format, format)));
        if (existing) return toMetadata(existing);
        const [used] = await tx.select({ count: count() }).from(taskReports).where(own);
        if (!used || used.count >= reportLimits.count) return 'busy' as const;
        const search = await searchForTask(tx, ownerId, taskId);
        const body = renderReport(format, { taskId, title: task.title, attempt: task.attempt, reply: task.reply, sources: search?.sources ?? researchSnapshots(task.urls, task.ledger) });
        const bytes = Buffer.byteLength(body);
        if (!bytes || bytes > reportLimits.bytes) return 'invalid' as const;
        const [report] = await tx.insert(taskReports).values({ ownerId, taskId, attempt: task.attempt, bytes, format, sha256: digest(body) }).returning(metadata);
        if (!report) throw new Error('Artifact metadata was not saved.');
        await tx.insert(reportObjects).values({ id: report.id, body });
        return toMetadata(report);
      });
    },
    async read(id: string) {
      const [row] = await db.select({ ...metadata, content: reportObjects.body }).from(taskReports).innerJoin(reportObjects, eq(reportObjects.id, taskReports.id)).where(and(own, eq(taskReports.id, id)));
      if (!row || Buffer.byteLength(row.content) !== row.bytes || digest(row.content) !== row.sha256) return undefined;
      const { content, ...entry } = row;
      return { report: toMetadata(entry), content };
    },
  };
}