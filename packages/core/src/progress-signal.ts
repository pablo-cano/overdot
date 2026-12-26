import type { TaskSnapshot } from './contracts';

export function progressSignal(task: Pick<TaskSnapshot, 'events' | 'state'>, now: number) {
  const events = task.events;
  const last = events.at(-1);
  if (!last || task.state === 'completed' || task.state === 'cancelled') return;
  if (last.failure === 'no_progress') return 'stopped' as const;
  if (last.failure === 'execution_budget') return 'budget' as const;
  if (last.failure === 'empty_output' || last.failure === 'output_limit') return 'incomplete' as const;
  const failures = events.filter((e) => e.failure && (e.kind === 'retry_scheduled' || e.kind === 'failed'));
  if (last.failure && failures.length > 1 && failures.at(-2)?.failure === last.failure)
    return 'repeat' as const;
  if (task.state === 'waiting_dependencies' && now - Date.parse(last.createdAt) >= 300000)
    return 'dependency' as const;
  if (task.state === 'running' && now - Date.parse(last.createdAt) >= 120000) return 'quiet' as const;
}

export function repeatedFailure(failures: readonly (string | null)[], failure: string) {
  return failure === 'execution_error' && failures.at(-1) === failure;
}
