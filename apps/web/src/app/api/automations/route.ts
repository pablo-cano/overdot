import { createAutomationSchema } from '@overdot/core/automation';
import { webResearchEnabled } from '@overdot/core/config';
import { automationRepository } from '@overdot/db/workspace';
import { getPreferences } from '@/i18n/request';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation, withWorkspace } from '@/server/http';

export function GET(request: Request) {
  return withWorkspace(request, async (_, ownerId) => json({ automations: await automationRepository(getDatabase(), ownerId).list() }));
}

export function POST(request: Request) {
  return withMutation(request, createAutomationSchema, async (_, ownerId, { requestId, values, expectedFirst }) => {
    const { locale } = await getPreferences();
    const result = await automationRepository(getDatabase(), ownerId).create(requestId, values, locale, webResearchEnabled(), expectedFirst);
    return typeof result === 'string' ? apiError(result) : json(result, 201);
  });
}
