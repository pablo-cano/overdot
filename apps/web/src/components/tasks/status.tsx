import { type TaskSnapshot, type TaskState } from '@overdot/core';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';

type DisplayState = TaskState | TaskSnapshot['attempts'][number]['state'] | 'dependencies_pause';
const labels = {
  queued: 'queued', running: 'running', retry_wait: 'retryWait', cancel_requested: 'cancelRequested',
  completed: 'completed', failed: 'failed', cancelled: 'cancelled', interrupted: 'interrupted', suspended: 'suspended', awaiting_approval: 'awaitingApproval', waiting_dependencies: 'waitingDependencies', dependencies_pause: 'dependenciesPause', scheduled: 'scheduled',
} as const satisfies Record<DisplayState, string>;

export const taskEventKeys = {
  queued: 'queued', started: 'started', retry_scheduled: 'retryScheduled', cancel_requested: 'cancelRequested',
  cancelled: 'cancelled', checkpoint_saved: 'checkpointSaved', completed: 'completed', failed: 'failed',
  approval_requested: 'approvalRequested', approval_granted: 'approvalGranted', approval_rejected: 'approvalRejected', approval_expired: 'approvalExpired',
  delegated: 'delegated', waiting_dependencies: 'waitingDependencies', dependencies_ready: 'dependenciesReady', execution_expired: 'executionExpired', scheduled: 'scheduled',
} as const satisfies Record<TaskSnapshot['events'][number]['kind'], string>;

export const taskFailureKeys = {
  interrupted: 'interrupted', execution_error: 'executionError', model_unavailable: 'modelUnavailable',
  deadline: 'deadline', output_limit: 'outputLimit', empty_output: 'emptyOutput',
  provider_authentication: 'providerAuthentication', provider_billing: 'providerBilling', provider_rate_limit: 'providerRateLimit',
  provider_unavailable: 'providerUnavailable', provider_rejected: 'providerRejected', provider_error: 'providerError', tool_unavailable: 'toolUnavailable',
  delegation_denied: 'delegationDenied', execution_budget: 'executionBudget', no_progress: 'noProgress',
} as const satisfies Record<NonNullable<TaskSnapshot['attempts'][number]['failure']>, string>;

export function TaskStatus({ state, live }: { state: DisplayState; live?: boolean }) {
  const t = useTranslations('Tasks.status');
  return (
    <span role={live ? 'status' : undefined} data-task-state={state} className={cn('inline-flex w-fit items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs font-semibold',
      state === 'failed' ? 'bg-card text-danger' : state === 'running' || state === 'completed' ? 'bg-accent text-brand-accent' : 'bg-sidebar text-muted-foreground')}>
      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />{t(labels[state])}
    </span>
  );
}
