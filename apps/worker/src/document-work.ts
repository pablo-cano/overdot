import { setTimeout as delay } from 'node:timers/promises';
import { artifactMedia, type ArtifactStore, type DocumentFormat, type DocumentReceipt, type DocumentRequest, type Locale } from '@overdot/core';
import { ProviderFailure } from '@overdot/agents';
import type { Database } from '@overdot/db';
import { artifactRepository, collectArtifacts, type DocumentSubject } from '@overdot/db/queue';
import { generateDocument } from '@overdot/documents';

export type DocumentTool = { format: DocumentFormat; create: (plan: DocumentRequest) => Promise<DocumentReceipt> };
export type DocumentForRun = (subject: DocumentSubject, ownerId: string, format: DocumentFormat, locale: Locale, signal: AbortSignal) => DocumentTool;

export function documentWorker(db: Database, store: ArtifactStore): DocumentForRun {
  return (subject, ownerId, format, locale, signal) => {
    let attempted = false;
    return { format, async create(plan) {
      signal.throwIfAborted();
      if (attempted || plan.format !== format) throw new ProviderFailure('execution_budget');
      attempted = true;
      const files = artifactRepository(db, ownerId, store);
      const context = await files.context(subject, true, format);
      if (!context) throw new ProviderFailure('tool_unavailable');
      try {
        const rendered = await generateDocument(plan, context.sources, locale);
        signal.throwIfAborted();
        const result = await files.create({ origin: 'generated', subject, running: true }, { format, filename: plan.filename ?? `overdot-deliverable.${artifactMedia[format].extension}`, ...rendered });
        if (typeof result === 'string') throw new ProviderFailure('tool_unavailable');
        return { artifactId: result.id, filename: result.filename, format };
      } catch { throw new ProviderFailure('tool_unavailable'); }
    } };
  };
}

export async function maintainArtifacts(db: Database, store: ArtifactStore, days: number, signal: AbortSignal) {
  while (!signal.aborted) {
    try { await collectArtifacts(db, store, days); }
    catch { console.warn(JSON.stringify({ event: 'artifact_cleanup_pending' })); }
    await delay(60_000, undefined, { signal }).catch(() => undefined);
  }
}
