import { setTimeout as delay } from 'node:timers/promises';
import { apiTransport, ApiFailure, type RequestOptions, type ClientOptions } from '@overdot/core/api-client';
import type { Input } from '@overdot/core/v1';
export { ApiFailure, type ClientOptions, type RequestOptions };
export type { Input, Output, Operation } from '@overdot/core/v1';
export class OverdotClient {
  readonly request: ReturnType<typeof apiTransport>;
  constructor(options: ClientOptions) {
    this.request = apiTransport(options);
  }
  capabilities = (options?: RequestOptions) => this.request('capabilities', {}, options);
  agents = { list: (after?: string, options?: RequestOptions) => this.request('list_agents', { after }, options) };
  projects = {
    list: (after?: string, options?: RequestOptions) => this.request('list_projects', { after }, options),
  };
  tasks = {
    create: (input: Input<'create_task'>, options?: RequestOptions) => this.request('create_task', input, options),
    get: (id: string, options?: RequestOptions) => this.request('get_task', { id }, options),
    cancel: (id: string, options?: RequestOptions) => this.request('cancel_task', { id }, options),
    events: (id: string, after?: string, options?: RequestOptions) =>
      this.request('events', { id, after }, options),
    result: (id: string, options?: RequestOptions) => this.request('get_task_result', { id }, options),
    wait: async (id: string, options: RequestOptions & { intervalMs?: number } = {}) => {
      const timeout = AbortSignal.timeout(options.timeoutMs ?? 120000);
      const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
      for (;;) {
        const state = await this.tasks.get(id, { ...options, signal });
        if (['completed', 'cancelled', 'failed'].includes(state.state))
          return this.tasks.result(id, { ...options, signal });
        await delay(Math.max(1200, options.intervalMs ?? 2000), undefined, { signal });
      }
    },
  };
  workflows = {
    start: (input: Input<'start_workflow'>, options?: RequestOptions) =>
      this.request('start_workflow', input, options),
    get: (id: string, options?: RequestOptions) => this.request('get_workflow_status', { id }, options),
  };
  blueprints = {
    list: (after?: string, options?: RequestOptions) => this.request('list_blueprints', { after }, options),
    run: (input: Input<'run_blueprint'>, options?: RequestOptions) => this.request('run_blueprint', input, options),
  };
  documents = {
    upload: (input: Input<'upload_document'>, options?: RequestOptions) =>
      this.request('upload_document', input, options),
    evidence: (id: string, options?: RequestOptions) => this.request('get_document_evidence', { id }, options),
  };
  usage = (options?: RequestOptions) => this.request('get_usage', {}, options);
}
