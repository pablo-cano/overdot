import {studioJobs} from './studio-jobs';
import { liveWorker } from './live-browser';
import { checkConnectors, readForTask } from './studio-mcp';
import { allowedOpenAIModels, artifactDirectory, artifactRetentionDays, databaseUrl, deploymentFence, deploymentPolicy, taskCapacity, transactionPooling, webResearchEnabled, webSearchEnabled } from '@overdot/core/config';
import { connectDatabase, configuredStore } from '@overdot/db';
import { automationScheduler, discoveryQueue, integrationDiscovery, taskQueue, turnQueue } from '@overdot/db/queue';
import { effectiveAccountModels, modelControl } from '@overdot/db/workspace';
import { documentWorker, maintainArtifacts } from './document-work';
import { runAutomationTriggers } from './automation-trigger';
import { runGitHubWorker } from './github-worker';
import { discoverIntegrations } from './integration-discovery';
import { serviceHeartbeat, recordReadiness, workerInstallationReady } from './readiness';
import { configuredTranscription, runMedia } from './media-worker';
import { refreshModelCatalog } from './model-refresh';
import { realtimeWorker } from './realtime-server';
import { fetchResearch } from './research';
import { runtimeFor, type RuntimeResolver } from './runtime';
import { runTaskWorker } from './task-worker';
import { runServiceObservation } from './service-observation';
import { runWorker } from './worker';
import { visualInputs } from './visual-inputs';
import { configuredSearch, researchTool, type DiscoverForRun } from './web-search';

const shutdown = new AbortController();
process.once('SIGINT', () => shutdown.abort());
process.once('SIGTERM', () => shutdown.abort());

try {
  const limits = taskCapacity();
  const deployment=deploymentPolicy();
  const connection = connectDatabase(databaseUrl(),{transactionPooling:transactionPooling()});
  const supervised = ['personal', 'desktop'].includes(process.env.OVERDOT_RUNTIME ?? '') && !!process.send;
  if (supervised) process.once('disconnect', () => shutdown.abort());
  const fenced=!!deploymentFence().installation;
  const coordinator = process.env.OVERDOT_RUNTIME === 'personal' ? await connection.db.$client.connect() : undefined;
  try {
    if (coordinator) {
      coordinator.once('error', () => shutdown.abort());
      const { rows } = await coordinator.query('SELECT pg_try_advisory_lock(331322610, 62) AS acquired');
      if (!rows[0]?.acquired) throw new Error('Another worker already owns this installation.');
    }
    const directory=artifactDirectory();
    if(fenced) await workerInstallationReady(connection.db,directory);
    console.info(JSON.stringify({ event: 'worker_started' }));
    const resolve: RuntimeResolver = async (choice) => runtimeFor(choice, choice.provider !== 'deterministic'
      ? await effectiveAccountModels(connection.db, choice.ownerId, allowedOpenAIModels(choice.ownerId)) : []);
    const search = discoveryQueue(connection.db);
    const discover: DiscoverForRun | undefined = webSearchEnabled() ? (subject, signal) => researchTool(search, subject, configuredSearch(), fetchResearch, signal) : undefined;
    const storage = configuredStore();
    const documents = storage ? documentWorker(connection.db, storage) : undefined;
    const visuals=storage?visualInputs(connection.db,storage):undefined;
    const occupancy={active:0,capacity:limits.local};
    await Promise.all([
      ...(supervised ? [serviceHeartbeat(connection.db, shutdown.signal)] : []),
      ...(fenced?[recordReadiness(connection.db,directory,shutdown.signal)]:[]),
      realtimeWorker(connection.db,shutdown.signal),
      runServiceObservation(connection.db,shutdown.signal,occupancy),
      runWorker(turnQueue(connection.db), shutdown.signal, resolve, discover, documents, visuals),
      runTaskWorker(taskQueue(connection.db, 1000, limits), shutdown.signal, 8_000, resolve, limits.local, webResearchEnabled() ? fetchResearch : undefined, discover, documents, visuals,readForTask(connection.db),occupancy),
      checkConnectors(connection.db,shutdown.signal),
      studioJobs(connection.db,shutdown.signal),
      liveWorker(connection.db,shutdown.signal),
      ...(storage ? [maintainArtifacts(connection.db, storage, artifactRetentionDays(), shutdown.signal),runMedia(connection.db,storage,shutdown.signal,configuredTranscription())] : []),
      refreshModelCatalog(modelControl(connection.db), shutdown.signal),
      discoverIntegrations(integrationDiscovery(connection.db), shutdown.signal),
      runAutomationTriggers(automationScheduler(connection.db), shutdown.signal),
      ...(deployment.localCoding?[runGitHubWorker(connection.db, shutdown.signal)]:[]),
    ]);
  } finally {
    coordinator?.release(true);
    await connection.close();
    if (supervised && process.connected) process.disconnect();
  }
} catch (error) {
  console.error(JSON.stringify({ event: 'worker_failed', kind: error instanceof Error ? error.name : 'Unknown' }));
  process.exitCode = 1;
}
