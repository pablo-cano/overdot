import { setTimeout as delay } from 'node:timers/promises';
import { mayUseAttachments } from '@overdot/core';
import { allowedOpenAIModels } from '@overdot/core/config';
import type { ClaimedTurn, TurnQueue } from '@overdot/db/queue';
import type { DocumentForRun } from './document-work';
import type { DiscoverForRun } from './web-search';
import type { VisualForRun } from './visual-inputs';
import { resilientRuntime,collectAgentResult, ExecutionFailure, failureCode, runtimeFor, type RuntimeResolver } from './runtime';

export async function executeTurn(queue: TurnQueue, turn: ClaimedTurn, shutdown: AbortSignal, resolve: RuntimeResolver = runtimeFor, discover?: DiscoverForRun, documents?: DocumentForRun, visualInputs?:VisualForRun) {
  const deadline = AbortSignal.timeout(42_000);
  const stopped = new AbortController();
  const finished = new AbortController();
  const signal = AbortSignal.any([shutdown, deadline, stopped.signal]);
  const watching = (async () => {
    try {
      while (!finished.signal.aborted && !signal.aborted) {
        await delay(350, undefined, { signal: AbortSignal.any([signal, finished.signal]) });
        if (!await queue.isRunning(turn.id)) { stopped.abort(); return; }
      }
    } catch { if (!finished.signal.aborted) stopped.abort(); }
  })();
  try {
    if(!await queue.isRunning(turn.id)) throw new ExecutionFailure('interrupted');
    const runtime = turn.secondaryModel?resilientRuntime(turn,resolve,model=>queue.switchModel(turn.id,turn.ownerId,model)):await resolve(turn);
    const searchWeb = turn.searchWeb ? discover?.({ id: turn.id, ownerId: turn.ownerId, lane: 'turn' }, signal) : undefined;
    if (turn.searchWeb && !searchWeb) throw new ExecutionFailure('tool_unavailable');
    const document = turn.documentFormat ? documents?.({ lane: 'turn', id: turn.id }, turn.ownerId, turn.documentFormat, turn.locale, signal) : undefined;
    if (turn.documentFormat && !document) throw new ExecutionFailure('tool_unavailable');
    const references = searchWeb ? [] : await queue.references(turn);
    const attachments = searchWeb || !turn.attachmentIds.length ? [] : await queue.attachments(turn);
    if(!mayUseAttachments(turn,attachments,turn.attachmentIds.length) || !visualInputs&&attachments.some(({image})=>!!image)) throw new ExecutionFailure('tool_unavailable');
    const visuals=attachments.some(({image})=>!!image)?await visualInputs?.(turn.ownerId,attachments,signal):undefined;
    signal.throwIfAborted();
    const result = await collectAgentResult(runtime, { ...turn, history: searchWeb ? [] : turn.history, references, attachments, visuals, searchWeb, document, reserveRequest: () => queue.reserveModelRequest(turn, allowedOpenAIModels(turn.ownerId),references),
      observeUsage: (usage) => queue.observeUsage(turn.id, usage),
    }, signal, (progress) => queue.saveProgress(turn.id, progress));
    if (await queue.saveProgress(turn.id, result) && await queue.finish(turn.id, 'completed')) {
      console.info(JSON.stringify({ event: 'turn_completed', turnId: turn.id, provider: turn.provider }));
    }
  } catch (error) {
    const reason = deadline.aborted ? 'deadline' : shutdown.aborted ? 'interrupted' : failureCode(error);
    await queue.finish(turn.id, 'failed', reason);
    if (!stopped.signal.aborted) console.error(JSON.stringify({ event: 'turn_failed', turnId: turn.id, provider: turn.provider, reason }));
  } finally { finished.abort(); await watching; }
}

export async function runWorker(queue: TurnQueue, shutdown: AbortSignal, resolve: RuntimeResolver = runtimeFor, discover?: DiscoverForRun, documents?: DocumentForRun, visualInputs?:VisualForRun) {
  while (!shutdown.aborted) {
    try {
      const expired = await queue.expire();
      if (expired) console.warn(JSON.stringify({ event: 'turn_leases_expired', count: expired }));
      const turn = await queue.claim(50_000);
      if (turn) {
        await executeTurn(queue, turn, shutdown, resolve, discover, documents,visualInputs);
        continue;
      }
    } catch {
      console.error(JSON.stringify({ event: 'worker_queue_unavailable' }));
      await delay(1200, undefined, { signal: shutdown }).catch(() => undefined);
    }
    await delay(180, undefined, { signal: shutdown }).catch(() => undefined);
  }
}
