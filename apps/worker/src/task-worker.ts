import {resilientRuntime} from './runtime';
import { setTimeout as delay } from 'node:timers/promises';
import {groundedSuggestion,type Suggestion,defaultTaskCapacity, type Delegation, type ResearchSource, type TaskFailure, type ToolArguments } from '@overdot/core';
import { allowedOpenAIModels } from '@overdot/core/config';
import { ProviderFailure, deterministicRuntime } from '@overdot/agents';
import { invokeControlledTool, referenceValues } from '@overdot/agents/controlled-mcp';
import type { ClaimedTask, TaskQueue } from '@overdot/db/queue';
import type { DocumentForRun } from './document-work';
import type { ResearchFetch } from './research';
import type { DiscoverForRun } from './web-search';
import type { VisualForRun } from './visual-inputs';
import { collectAgentResult, ExecutionFailure, failureCode, runtimeFor, type RuntimeResolver } from './runtime';

const executionMs = 42_000;

export async function watchLease(queue: TaskQueue, task: ClaimedTask, stop: AbortSignal, interrupt: AbortController, leaseMs: number) {
  try {
    while (!stop.aborted) {
      await delay(Math.min(500, leaseMs / 4), undefined, { signal: stop });
      if (!await queue.renew(task, leaseMs, task.codingBudget ? allowedOpenAIModels(task.ownerId) : [])) {
        interrupt.abort();
        return;
      }
    }
  } catch {
    if (!stop.aborted) interrupt.abort();
  }
}

export async function executeTask(queue: TaskQueue, task: ClaimedTask, shutdown: AbortSignal, leaseMs: number, resolve: RuntimeResolver = runtimeFor, fetchSource?: ResearchFetch, discover?: DiscoverForRun, documents?: DocumentForRun, visualInputs?:VisualForRun,remote?:(task:ClaimedTask,signal:AbortSignal,period?:import('@overdot/core').PeriodChoice)=>Promise<{reading:string}>) {
  const interrupt = new AbortController();
  const finished = new AbortController();
  const deadline = AbortSignal.timeout(Math.max(0, Math.min(executionMs, task.deadlineAt ? task.deadlineAt.getTime() - Date.now() : executionMs)));
  const suspension = new AbortController();
  const signal = AbortSignal.any([shutdown, deadline, interrupt.signal, suspension.signal]);
  const watching = watchLease(queue, task, AbortSignal.any([finished.signal, signal]), interrupt, leaseMs);
  let failure: TaskFailure | undefined;
  try {
    signal.throwIfAborted();
    const prepared = await queue.prepare(task);
    if (!prepared) throw new ExecutionFailure(task.parentId ? 'delegation_denied' : 'interrupted');
    const action = await queue.tool(task);
    if (action === null) throw new ExecutionFailure('tool_unavailable');
    if (action) {
      signal.throwIfAborted();
      if (!await queue.beginDispatch(task)) throw new ExecutionFailure('interrupted');
      signal.throwIfAborted();
      const admission = await queue.admitTool(task, undefined, action.fingerprint);
      if (admission) throw new ExecutionFailure(admission);
      signal.throwIfAborted();
      const output = await invokeControlledTool(action.tool, action.parameters, signal);
      signal.throwIfAborted();
      const result = { reply: JSON.stringify(output), wordCount: null, trialCalls: [action.tool + ":" + action.parameters.code] };
      if (!await queue.checkpoint(task, result, { fingerprint: action.fingerprint, result: output })) throw new ExecutionFailure('tool_unavailable');
    } else {
      const runtime = task.secondaryModel && !prepared.trial ?resilientRuntime(task,resolve,model=>queue.switchModel(task,model)):await resolve(task);
      if (task.catalogConnection && !await queue.allowsModelTool(task, 'read_catalog')) throw new ExecutionFailure('tool_unavailable');
      const trialCalls: string[] = [];
      const simulate = async (tool: 'read_catalog' | 'stage_review', parameters: ToolArguments) => {
        signal.throwIfAborted();
        if (!await queue.recordSimulation(task,tool,parameters)) throw new ProviderFailure('execution_budget');
      };
      const readCatalog = prepared.simulateTools ? async (parameters: ToolArguments) => {
        await simulate('read_catalog',parameters);
        return { code: parameters.code, reference: referenceValues[parameters.code] };
      } : task.catalogConnection ? async (parameters: ToolArguments) => {
        const admission = await queue.admitTool(task, 'read_catalog');
        if (admission) throw new ProviderFailure(admission);
        trialCalls.push('read_catalog:' + parameters.code);
        return invokeControlledTool('read_catalog', parameters, signal);
      } : undefined;
      if (task.reviewConnection && !await queue.allowsModelTool(task, 'stage_review')) throw new ExecutionFailure('tool_unavailable');
      const proposeReview = prepared.simulateTools ? async (parameters: ToolArguments) => {
        await simulate('stage_review',parameters);
        return { pending: true } as const;
      } : task.reviewConnection ? async (parameters: ToolArguments) => {
        if (!await queue.propose(task, parameters)) throw new ProviderFailure('tool_unavailable');
        suspension.abort();
        return { pending: true } as const;
      } : undefined;
      signal.throwIfAborted();
      if (!await queue.beginDispatch(task)) throw new ExecutionFailure('interrupted');
      signal.throwIfAborted();
      const searchWeb = task.searchWeb ? discover?.({ id: task.id, ownerId: task.ownerId, number: task.number, lane: 'task' }, signal) : undefined;
      if (task.searchWeb && !searchWeb) throw new ExecutionFailure('tool_unavailable');
      const document = task.documentFormat ? documents?.({ lane: 'task', id: task.id, number: task.number }, task.ownerId, task.documentFormat, task.locale, signal) : undefined;
      if (task.documentFormat && !document) throw new ExecutionFailure('tool_unavailable');
      let research: ResearchSource[] | undefined;
      if (task.researchUrls.length) {
        if (!fetchSource) throw new ExecutionFailure('tool_unavailable');
        research = [];
        for (let index = 0; index < task.researchUrls.length; index++) {
          signal.throwIfAborted();
          const reserved = await queue.reserveResearch(task, index);
          if (!reserved) throw new ExecutionFailure('interrupted');
          signal.throwIfAborted();
          const content = task.navigation?await (await import('./navigation')).navigate(queue,task,reserved.url,signal).catch(()=>null):await fetchSource(reserved.url, signal);
          signal.throwIfAborted();
          const result = await queue.completeResearch(task, reserved, content);
          if (!result) throw new ExecutionFailure('interrupted');
          research.push(result);
        }
      }
      const collaboration = task.maxChildren || task.parentId ? {
        child: !!task.parentId, limit: task.maxChildren, collaborators: prepared.collaborators, shareKnowledge: prepared.shareKnowledge,
        results: prepared.results, priorWork: prepared.priorWork,
        delegate: async (input: Delegation) => {
          const children = await queue.delegate(task, input, allowedOpenAIModels(task.ownerId));
          return { accepted: children !== null, children: children ?? [] };
        },
        wait: async () => {
          const waiting = await queue.waitForChildren(task);
          if (waiting) suspension.abort();
          return { waiting };
        },
      } : undefined;
      if(!visualInputs&&prepared.attachments.some(({image})=>!!image)) throw new ExecutionFailure('tool_unavailable');
      const visuals=prepared.attachments.some(({image})=>!!image)?await visualInputs?.(task.ownerId,prepared.attachments,signal):undefined;
      const selectedRuntime = !task.connectorPin&&!prepared.attachments.length&& research && !research.some(({ content }) => content) ? deterministicRuntime : runtime;
      if(task.connectorPin&&!remote)throw new ExecutionFailure('tool_unavailable');
      let invoked=false;
      const readConnection=task.connectorPin&&remote?async(period?:import('@overdot/core').PeriodChoice,choices?:number[])=>{
        if(invoked)throw new ProviderFailure('execution_budget');
        invoked=true;
        if(task.connectorPin?.extras){
          const pins=[task.connectorPin,...task.connectorPin.extras];
          if(!choices?.length||choices.length>pins.length||new Set(choices).size!==choices.length)throw new ProviderFailure('tool_unavailable');
          const results=[];
          for(const i of choices){
            const pin=pins[i-1];
            if(!pin||!Number.isInteger(i)||!task.sourceLabels?.[i-1])throw new ProviderFailure('tool_unavailable');
            const denial=await queue.admitTool(task);
            if(denial)throw new ProviderFailure(denial);
            const value=await remote({...task,connectorPin:{id:pin.id,revision:pin.revision}},signal);
            results.push({source:task.sourceLabels[i-1],revision:pin.revision,reading:value.reading.slice(0,2000)});
          }
          return {reading:JSON.stringify(results)};
        }
        const admission=await queue.admitTool(task);
        if(admission)throw new ProviderFailure(admission);
        return remote(task,signal,period);
      }:undefined;
      let suggestion:Suggestion|undefined;
      const suggestLesson=task.learn&&!collaboration&&!visuals&&!document&&!research&&!searchWeb&&!readConnection?async(value:Suggestion)=>{
        if(suggestion)return {accepted:false};
        const draft=groundedSuggestion(value,task.prompt);
        if(!draft||await queue.admitTool(task))return {accepted:false};
        suggestion=draft;
        return {accepted:true};
      }:undefined;
      const result = await collectAgentResult(selectedRuntime, {
        background:true,
        suggestLesson,
        readConnection,dynamicRange:task.connectorPin?.dynamic,
        ...task,simulateTools:prepared.simulateTools,eventData:prepared.eventData, references: prepared.references, attachments: prepared.attachments, visuals, research, searchWeb, document, readCatalog, proposeReview, collaboration,
        admitWordCount: async () => {
          const admission = await queue.admitTool(task);
          if (admission) throw new ProviderFailure(admission);
        },
        reserveRequest: () => queue.reserveModelRequest(task, allowedOpenAIModels(task.ownerId),prepared.references), observeUsage: (usage) => queue.observeUsage(task, usage),
      }, signal, (progress) => queue.progress(task, progress));
      if (!await queue.waitForChildren(task) && !await queue.checkpoint(task, {...result, trialCalls, ...(suggestion ? {suggestion} : {})})) throw new ExecutionFailure('interrupted');
    }
  } catch (error) {
    failure = deadline.aborted ? 'deadline' : signal.aborted ? 'interrupted' : failureCode(error);
  } finally {
    finished.abort();
    await watching;
  }
  const state = await queue.settle(task, failure);
  if (state) console.info(JSON.stringify({ event: 'task_attempt_settled', taskId: task.id, attempt: task.number, state }));
}

export async function runTaskWorker(queue: TaskQueue, shutdown: AbortSignal, leaseMs = 8_000, resolve: RuntimeResolver = runtimeFor, slots: number = defaultTaskCapacity.local, fetchSource?: ResearchFetch, discover?: DiscoverForRun, documents?: DocumentForRun, visualInputs?:VisualForRun,remote?:(task:ClaimedTask,signal:AbortSignal)=>Promise<{reading:string}>,occupancy?:{active:number}) {
  const active = new Set<Promise<void>>();
  let waitingForSlot: AbortController | undefined;
  let sweepAt = 0;
  let idleMs = 120;
  while (!shutdown.aborted) {
    try {
      if (Date.now() >= sweepAt) {
        await queue.expireApprovals();
        await queue.advanceTrees();
        let recovered = 0;
        while (recovered < 8 && !shutdown.aborted && await queue.reconcileExpired()) recovered++;
        if (recovered) console.warn(JSON.stringify({ event: 'task_leases_reconciled', count: recovered }));
        sweepAt = Date.now() + (active.size || recovered ? 300 : Math.max(300, idleMs));
      }
      if (shutdown.aborted) break;
      const task = active.size < slots ? await queue.claim(leaseMs) : undefined;
      if (task) {
        idleMs = 120;
        const execution = executeTask(queue, task, shutdown, leaseMs, resolve, fetchSource, discover, documents,visualInputs,remote)
          .catch(() => console.error(JSON.stringify({ event: 'worker_task_settlement_unavailable' })))
          .finally(() => {
            active.delete(execution);
            if(occupancy)occupancy.active=active.size;
            waitingForSlot?.abort();
          });
        active.add(execution);
        if(occupancy)occupancy.active=active.size;
        continue;
      }
    } catch {
      console.error(JSON.stringify({ event: 'worker_task_queue_unavailable' }));
      await delay(1200, undefined, { signal: shutdown }).catch(() => undefined);
    }
    if (active.size >= slots) {
      waitingForSlot = new AbortController();
      const signal = AbortSignal.any([shutdown, waitingForSlot.signal]);
      await delay(Math.max(1,sweepAt-Date.now()), undefined, { signal }).catch(() => undefined);
      waitingForSlot = undefined;
    } else {
      await delay(active.size ? 120 : idleMs, undefined, { signal: shutdown }).catch(() => undefined);
    }
    idleMs = active.size ? 120 : Math.min(480, idleMs * 2);
  }
  await Promise.all(active);
}
