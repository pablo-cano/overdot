import { readFileSync } from 'node:fs';
import type { TaskFailure } from '@overdot/core';
import { boundedLines, codingEventSchema, codingUuid, gatewayLimits, liveProbeCaps, registerCodingSchema, type CodingActivity } from '@overdot/core/coding';
import { allowedOpenAIModels, databaseUrl, deploymentPolicy, taskCapacity } from '@overdot/core/config';
import { connectDatabase, type Database } from '@overdot/db';
import { eligibleCodingProbe, protectGitHubRevision, registerCodingRepository, registerGitHubConnection, revokeCodingRepository, scopedRepositoryContext, taskQueue } from '@overdot/db/queue';
import { codingRepository, taskRepository } from '@overdot/db/workspace';
import { createCodingGateway, gatewayDescriptor, liveCodingEnabled } from './coding-gateway';
import { workerApiKey } from './runtime';
import { watchLease } from './task-worker';

const send = (record: object) => process.stdout.write(`${JSON.stringify(record)}\n`);
const leaseMs = 8000;

async function run(db: Database, onlyTaskId?: string) {
  const queue = taskQueue(db, 1000, taskCapacity());
  const live = !!onlyTaskId && liveCodingEnabled(onlyTaskId);
  if (live && (!workerApiKey() || !await eligibleCodingProbe(db, onlyTaskId, allowedOpenAIModels))) { send({ type: 'idle' }); return; }
  const claim = await queue.claim(leaseMs, 'coding', onlyTaskId, live);
  if (!claim?.codingRepositoryId) { send({ type: 'idle' }); return; }
  const interrupt = new AbortController();
  const finished = new AbortController();
  const duration = live ? liveProbeCaps.durationMs : claim.codingBudget ? 44_000 : 39_000;
  const deadline = AbortSignal.timeout(Math.max(0, Math.min(duration, claim.deadlineAt ? claim.deadlineAt.getTime() - Date.now() : duration)));
  const signal = AbortSignal.any([interrupt.signal, deadline]);
  const heartbeat = watchLease(queue, claim, AbortSignal.any([finished.signal, signal]), interrupt, leaseMs);
  const shutdown = () => interrupt.abort();
  process.once('SIGTERM', shutdown);
  signal.addEventListener('abort', () => { send({ type: 'stop' }); process.stdin.destroy(); }, { once: true });
  let failure: TaskFailure | undefined = 'interrupted';
  try {
    const repo = await codingRepository(db, claim.ownerId).get(claim.codingRepositoryId);
    if (claim.provider === 'openai' && !liveCodingEnabled(claim.id)) { failure = 'model_unavailable'; return; }
    if (!repo || !await queue.beginDispatch(claim, allowedOpenAIModels(claim.ownerId))) { failure = 'tool_unavailable'; return; }
    const descriptor = gatewayDescriptor(claim, repo.policy?.recipe);
    const models = descriptor ? createCodingGateway(queue, claim, descriptor, live ? signal : AbortSignal.any([signal, AbortSignal.timeout(gatewayLimits.durationMs)])) : undefined;
    send({ type: 'launch', job: { id: claim.id, ownerId: claim.ownerId, repositoryId: repo.id, revision: repo.revision, objective: claim.prompt,
      knowledge: claim.includeRepositoryKnowledge ? scopedRepositoryContext(claim.prompt, repo.knowledge, repo.references) : undefined,
      gateway: descriptor, toolLimit: descriptor ? claim.toolLimit : undefined, plan: descriptor ? repo.protectedPlan : undefined, policy: repo.policy, files: repo.snapshot ?? undefined } });
    const codingActivity: CodingActivity[] = [];
    for await (const line of boundedLines(process.stdin, descriptor ? 315_000 : 24_000)) {
      signal.throwIfAborted();
      const message = codingEventSchema.parse(JSON.parse(line));
      if (message.type === 'model') {
        if (!models || codingActivity[0] !== 'ready') throw new Error('Unauthorized model frame.');
        if (!await models(message.sequence, message.request, send)) { failure = 'provider_rejected'; break; }
        continue;
      }
      if (message.type === 'failed') { failure = 'execution_error'; break; }
      if (message.type === 'event') {
        if (descriptor ? (message.action === 'ready') !== (codingActivity.length === 0) : message.action !== ['ready', 'read', 'edit', 'bash'][codingActivity.length]) throw new Error('Invalid coding event order.');
        if (message.action !== 'ready' && await queue.admitTool(claim)) throw new Error('Coding tool allowance denied.');
        codingActivity.push(message.action);
        if (!await queue.progress(claim, { reply: '', wordCount: null, codingActivity })) throw new Error('Coding lease no longer valid.');
      }
      if (message.type === 'result') {
        if ((descriptor ? codingActivity[0] !== 'ready' : codingActivity.length !== 4) || message.result.tools.join(',') !== codingActivity.slice(1).join(',') ||
          !await queue.checkpoint(claim, { reply: 'coding_candidate', wordCount: null, codingActivity, codingResult: message.result, codingEvidence: message.evidence, codingChanges: message.changes })) throw new Error('Coding result was not accepted.');
        failure = undefined;
        break;
      }
    }
  } catch { failure = deadline.aborted ? 'deadline' : signal.aborted ? 'interrupted' : 'execution_error'; }
  finally {
    finished.abort();
    process.off('SIGTERM', shutdown);
    await heartbeat;
    const state = await queue.settle(claim, failure);
    send({ type: 'settled', state: state ?? 'unavailable' });
    process.stdin.destroy();
  }
}

const connection = connectDatabase(databaseUrl());
try {
  if(!deploymentPolicy().localCoding) throw new Error('Local execution is not available in this deployment.');
  const action = process.argv[2];
  if (action === 'run') await run(connection.db, codingUuid.optional().parse(process.argv[3]));
  else if (action === 'probe-preflight' || action === 'probe-report') {
    const id = codingUuid.parse(process.argv[3]);
    if (!liveCodingEnabled(id)) throw new Error('Unapproved coding probe.');
    if (action === 'probe-preflight') {
      const binding = workerApiKey() && await eligibleCodingProbe(connection.db, id, allowedOpenAIModels);
      if (!binding) throw new Error('Ineligible coding probe.');
      send(binding);
    } else {
      const ownerId = readFileSync(0, 'utf8');
      if (!ownerId || ownerId.length > 128) throw new Error('Invalid coding probe owner.');
      const snapshot = await taskRepository(connection.db, ownerId).find(id);
      if (!snapshot) throw new Error('Unknown coding probe.');
      const attempt = snapshot.attempts.at(-1);
      send({ state: snapshot.state, model: snapshot.model, requests: snapshot.codingRequests.map(({ reserved, usage, state }) => ({ reserved, usage, state })),
        tools: attempt?.codingActivity, failure: attempt?.failure ?? null, candidate: !!attempt?.codingResult, candidateTestPassed: attempt?.codingResult?.testOutput.includes('# fail 0') ?? false,
        protectedEvidence: attempt?.codingEvidence ?? null,
        protectedOutcome: attempt?.codingEvidence?.outcome ?? 'not_run' });
    }
  } else if (action === 'github-connect') {
    send({ registered: await registerGitHubConnection(connection.db, JSON.parse(readFileSync(0, 'utf8'))) });
  } else if (action === 'github-protect') {
    send({ id: await protectGitHubRevision(connection.db, codingUuid.parse(process.argv[3]), JSON.parse(readFileSync(0, 'utf8'))) });
  } else if (action === 'register') {
    const input = registerCodingSchema.parse(JSON.parse(readFileSync(0, 'utf8')));
    send({ registered: await registerCodingRepository(connection.db, input) });
  } else if (action === 'revoke') {
    const id = codingUuid.parse(JSON.parse(readFileSync(0, 'utf8')));
    await revokeCodingRepository(connection.db, id);
    send({ revoked: true });
  } else throw new Error('Unsupported coding bridge operation.');
} catch { process.stderr.write('Coding bridge unavailable.\n'); process.exitCode = 1; }
finally { await connection.close(); }
