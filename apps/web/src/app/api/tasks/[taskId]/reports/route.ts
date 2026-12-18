import { idSchema, reportRequest } from '@overdot/core';
import { taskReportRepository } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation, withWorkspace } from '@/server/http';

type Params = { params: Promise<{ taskId: string }> };

export function GET(request: Request, { params }: Params) {
  return withWorkspace(request, async (_, ownerId) => {
    const { taskId } = await params;
    if (!idSchema.safeParse(taskId).success) return apiError('notFound');
    const reports = await taskReportRepository(getDatabase(), ownerId).list(taskId);
    return reports ? json({ reports }) : apiError('notFound');
  });
}

export function POST(request: Request, { params }: Params) {
  return withMutation(request, reportRequest, async (_, ownerId, { format }) => {
    const { taskId } = await params;
    if (!idSchema.safeParse(taskId).success) return apiError('notFound');
    const report = await taskReportRepository(getDatabase(), ownerId).create(taskId, format);
    return typeof report === 'string' ? apiError(report) : json(report);
  });
}
