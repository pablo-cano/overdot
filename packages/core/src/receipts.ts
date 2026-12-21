import type { TaskSnapshot } from './contracts';

type Timeline = Pick<TaskSnapshot,'createdAt'|'finishedAt'|'events'|'scheduledFor'>;

export function receipt(task: Timeline, asOf?: string) {
  const sums = { queue:0, active:0, human:0, retry:0, dependency:0, scheduled:0, gap:0 };
  const segments:{kind:keyof typeof sums;ms:number;event:number|null}[]=[];
  let event:number|null=null;
  const start = Date.parse(task.createdAt);
  const end = Date.parse(task.finishedAt ?? asOf ?? '');
  const elapsed = end >= start ? end-start : null;
  let previous = start;
  let mode: keyof typeof sums = 'gap';
  let incomplete = elapsed === null;
  const seen = new Map<number,Timeline['events'][number]>();
  const events = [...task.events].sort((a,b)=>a.id-b.id);
  const invalid = () => ({elapsed,segments:[] as typeof segments, sums:{queue:0,active:0,human:0,retry:0,dependency:0,scheduled:0,gap:elapsed ?? 0},incomplete:true});
  if (elapsed === null) return invalid();
  const record=(ms:number)=>{
    if(!ms)return;
    sums[mode]+=ms;
    const last=segments.at(-1);
    if(last && last.kind===mode)last.ms+=ms;
    else segments.push({kind:mode,ms,event:mode==='gap'?null:event});
  };
  const add = (until:number) => {
    if (mode === 'scheduled') {
      const due = Date.parse(task.scheduledFor ?? '');
      if (!Number.isFinite(due)) mode = 'gap';
      else if (due < until) {
        record(Math.max(0,due-previous));
        previous = Math.max(previous,due);
        mode = 'queue';
      }
    }
    record(until-previous);
    previous = until;
  };
  let closed = false;
  for (const e of events) {
    const prior = seen.get(e.id);
    if (prior) {
      if (prior.kind!==e.kind || prior.createdAt!==e.createdAt || prior.attemptNumber!==e.attemptNumber) return invalid();
      continue;
    }
    seen.set(e.id,e);
    const at = Date.parse(e.createdAt);
    const terminal = ['failed','completed','cancelled','approval_expired','approval_rejected'].includes(e.kind);
    if (closed || !Number.isFinite(at) || at<previous || (at>end && !terminal)) return invalid();
    if (e.kind==='completed' && mode!=='active') {
      incomplete=true;
      mode='gap';
    }
    add(Math.min(at,end));
    event=e.id;
    switch(e.kind) {
      case 'scheduled': mode='scheduled'; break;
      case 'queued': case 'approval_granted': case 'dependencies_ready': mode='queue'; break;
      case 'started': mode='active'; break;
      case 'retry_scheduled': mode='retry'; break;
      case 'approval_requested': mode='human'; break;
      case 'waiting_dependencies': mode='dependency'; break;
      case 'execution_expired': case 'cancel_requested': case 'checkpoint_saved': case 'delegated': break;
      default: closed=true; mode='gap';
    }
  }
  if (task.finishedAt && !closed) {
    incomplete=true;
    mode='gap';
  }
  add(end);
  return {elapsed,sums,segments,incomplete:incomplete || sums.gap>0};
}

type Entry = {count:number;usage:{inputTokens:number|null;outputTokens:number|null;calls?:number}|null};
export function usageSummary(entries: Entry[]) {
  let requests=0, records=0, complete=0, aggregates=0, calls=0;
  let tokens:number|null=null;
  for (const {count,usage} of entries) {
    if (!count) continue;
    requests+=count;
    records++;
    calls+=usage?.calls ?? 0;
    if (count>1 && (usage?.inputTokens!=null || usage?.outputTokens!=null)) aggregates++;
    if (usage?.inputTokens!=null && usage.outputTokens!=null) complete++;
    if (usage?.inputTokens!=null || usage?.outputTokens!=null)
      tokens=(tokens ?? 0)+(usage?.inputTokens ?? 0)+(usage?.outputTokens ?? 0);
  }
  const missing=records-complete;
  return {requests,records,complete,missing,aggregates,tokens,calls,coverage:requests===records ? complete : null};
}

export function metered(task: Pick<TaskSnapshot,'codingMode'|'codingRequests'|'attempts'>, attempt?:number) {
  return usageSummary(task.codingMode==='gateway'
    ? task.codingRequests.filter(a=>!attempt || a.attempt===attempt).map(a=>({count:1,usage:a.usage}))
    : task.attempts.filter(a=>!attempt || a.number===attempt).map(a=>({count:a.modelRequests,usage:a.usage})));
}
