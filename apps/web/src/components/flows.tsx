'use client';
import { useEffect, useRef, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  matchesStep,
  createAgentSchema,
  resourceIdSchema,
  taskSnapshotSchema,
  isTaskActive,
  type TaskSnapshot,
  type FlowAction,
  type ApiError,
} from '@overdot/core';
import { post } from '@/lib/http-client';
import { Button } from './ui/button';
import { Choice } from './ui/choice';
import { Textarea, Input } from './ui/fields';
import { TaskStatus } from './tasks/status';

export function useFlow() {
  const [pending, start] = useTransition();
  const [error, set] = useState<ApiError>();
  const router = useRouter();
  const t = useTranslations();
  const submitting = useRef(false);
  const run = (action: FlowAction, accepted?: (id: string) => void) => {
    if (submitting.current) return;
    submitting.current = true;
    start(async () => {
      try {
        set(undefined);
        const res = await post('/api/flows', action, resourceIdSchema);
        if ('error' in res) return set(res.error);
        accepted?.(res.data.id);
        router.refresh();
      } finally {
        submitting.current = false;
      }
    });
  };
  return { pending, run, error: error && <p role="alert">{t(`Errors.${error}`)}</p> };
}
export function TestAgent({ base, values, available }: { base: string; values: unknown; available: boolean }) {
  const t = useTranslations();
  const { pending, run, error } = useFlow();
  const [sample, change] = useState(''),
    [id, pick] = useState(''),
    [task, update] = useState<TaskSnapshot>();
  const draft = createAgentSchema.safeParse(values).data;
  useEffect(() => {
    if (!id) return;
    let active = true,
      timeout: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const response = await fetch('/api/tasks/' + id, { cache: 'no-store' });
        if (!active || !response.ok) return;
        const data = taskSnapshotSchema.parse(await response.json());
        if (!active) return;
        update(data);
        if (isTaskActive(data.state)) timeout = setTimeout(poll, 1800);
      } catch {
        return;
      }
    }
    void poll();
    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [id]);
  const attempt = task?.attempts.at(-1);
  return (
    <details className="rounded-xl border p-3 text-sm">
      <summary className="cursor-pointer font-semibold">{t('Flow.test')}</summary>
      <p className="my-2">{t('Flow.sandbox')}</p>
      <label>
        {t('Tasks.objective')}
        <Textarea
          maxLength={1200}
          value={sample}
          onChange={(e) => {
            change(e.target.value);
            pick('');
            update(undefined);
          }}
        />
      </label>
      <Button
        type="button"
        className="my-2"
        variant="outline"
        disabled={!draft || !available || !sample.trim() || pending || !!(task && isTaskActive(task.state))}
        onClick={() =>
          draft &&
          run({ action: 'dryRun', agent: base, id: crypto.randomUUID(), draft, objective: sample }, pick)
        }
      >
        {t('Flow.test')}
      </Button>
      {error}
      {id && (
        <Link className="mx-3 underline" href={'/workspace/tasks/' + id}>
          {t('Approvals.openTask')}
        </Link>
      )}
      {task && (
        <div aria-live="polite">
          <TaskStatus state={task.state} />
          <p className="my-2 whitespace-pre-wrap break-words">{attempt?.reply}</p>
          {attempt && attempt.modelRequests > 0 && (
            <p className="text-xs text-muted-foreground">
              {t('Collaboration.modelRequests', { count: attempt.modelRequests })} ·{' '}
              {attempt.usage?.inputTokens != null && attempt.usage.outputTokens != null
                ? t('Collaboration.tokens', {
                    input: attempt.usage.inputTokens,
                    output: attempt.usage.outputTokens,
                  })
                : t('Collaboration.usageUnavailable')}
            </p>
          )}
        </div>
      )}
    </details>
  );
}
type Data = Awaited<ReturnType<typeof import('@overdot/db/workspace').flowView>>;
const newStep = () => ({ prompt: '', executor: 'base', source: 'previous', independent:false, expect: '', when: '', otherwise: '', review: true });
export function FlowPanel({team=false,
  agents,
  data,
  research,
}: {
  agents: { id: string; name: string | null }[];
  team?:boolean; data: Data;
  research: boolean;
}) {
  const t = useTranslations(),
    router = useRouter();
  const [batch, toggle] = useState(false),
    [steps, edit] = useState([newStep(), newStep()]);
  const { run, pending, error } = useFlow();
  useEffect(()=>{
    const reveal=()=>{
      if(location.hash!=='#workflows'&&!location.hash.startsWith('#flow-'))return;
      document.querySelector<HTMLDetailsElement>('#workflows')?.setAttribute('open','');
      document.getElementById(location.hash.slice(1))?.scrollIntoView();
    };
    reveal();
    addEventListener('hashchange',reveal);
    return ()=>removeEventListener('hashchange',reveal);
  },[]);
  const waiting = data.chains.filter(c => c.status === 'waiting' || c.held).length;
  const active =
    data.chains.some((c) => c.status === 'running' && !(c.held && c.state === 'completed')) ||
    data.batches.some((b) => !['completed', 'failed', 'cancelled'].includes(b.state));
  useEffect(() => {
    if (!active&&!team) return;
    const timer = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(timer);
  }, [router, active,team]);
  const patch = (index: number, update: Partial<ReturnType<typeof newStep>>) =>
    edit((old) => old.map((s, i) => (i === index ? { ...s, ...update } : s)));
  return (
    <details id="workflows" className="mb-5 min-w-0 rounded-2xl border bg-card p-4 text-sm">
      <summary className="cursor-pointer font-semibold">
        {t('Flow.title')}
        {!!waiting && ' · ' + t('Supervision.inbox') + ' (' + waiting + ')'}
      </summary>
      <form
        className="my-4 grid min-w-0 gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget),
            agent = String(form.get('agent')),
            id = crypto.randomUUID();
          if (batch)
            run({
              action: 'batch',
              agent,
              id,
              objective: String(form.get('question')),
              urls: [...new Set(String(form.get('urls')).split(/\s+/u).filter(Boolean))],
            });
          else
            run({
              action: 'chain',quorum:team&&form.has('shared')?2:1,
              requestCap: Number(form.get('requestCap')),
              agent,
              id,
              steps: steps.map((s) => ({
                ...s,
                executor: s.executor === 'base' ? undefined : s.executor,
                source: s.source === 'previous' ? undefined : Number(s.source),
                otherwise: (s.when.trim() && s.otherwise.trim()) || undefined,
              })),
            });
        }}
      >
         {team&&<label><input type="checkbox" name="shared"/> {t('Team.quorum')}<span className="block text-muted-foreground">{t('Team.rule')}</span></label>}
        <label className="sr-only" htmlFor="flow-agent">{t('Flow.executor')}</label>
        <Choice
          id="flow-agent"
          name="agent"
          defaultValue={agents[0]?.id}
          items={agents.map((a) => ({ value: a.id, label: a.name ?? t('Agents.defaultName') }))}
        />
        {research && (
          <label>
            <input type="checkbox" checked={batch} onChange={(e) => toggle(e.target.checked)} />{' '}
            {t('Flow.bulk')}
          </label>
        )}
        {batch ? (
          <>
            <label>
              {t('Tasks.objective')}
              <Input required name="question" />
            </label>
            <label>
              {t('Research.urls')}
              <Textarea required name="urls" rows={5} />
            </label>
          </>
        ) : (
          <>
            <p className="text-muted-foreground">{t('Handoff.help')}</p>
            <label>{t('Reliability.limit')}
              <Input type="number" name="requestCap" min={1} max={48} defaultValue={16} required />
            </label>
            {steps.map((s, i) => (
              <fieldset key={i} className="grid gap-2 rounded-xl border p-3">
                <legend>
                  {i + 1} · {t('Tasks.objective')}
                </legend>
                <Input
                  required
                  aria-label={t('Flow.step', { number: i + 1 })}
                  value={s.prompt}
                  onChange={(e) => patch(i, { prompt: e.target.value })}
                />
                <label>{t('Reliability.expect')}
                  <Input maxLength={120} value={s.expect} onChange={e => patch(i, {expect:e.target.value})} />
                </label>
                {!!i && (
                  <>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="min-w-0">
                        <label htmlFor={'executor-' + i}>{t('Handoff.assign')}</label>
                        <Choice id={'executor-' + i} value={s.executor} onChange={executor => patch(i,{executor})}
                          items={[{value:'base',label:t('Flow.executor')},...agents.map(a => ({value:a.id,label:a.name ?? t('Agents.defaultName')}))]} />
                      </div>
                      <div className="min-w-0">
                        <label htmlFor={'input-' + i}>{t('Handoff.source')}</label>
                        <Choice id={'input-' + i} value={s.source} onChange={source => patch(i,{source})}
                          items={[{value:'previous',label:t('Handoff.previous')},...steps.slice(0,i-1).map((_,j)=>({value:String(j+1),label:t('Handoff.from',{n:j+1})}))]} />
                      </div>
                    </div>
                    <Button type="button" aria-pressed={s.independent} variant={s.independent?'default':'outline'}
                      className="h-auto whitespace-normal" onClick={()=>patch(i,{independent:!s.independent})}>
                      {t('Handoff.review')}
                    </Button>
                    <label>
                      {t('Flow.when')}
                      <Input
                        maxLength={120}
                        value={s.when}
                        onChange={(e) => patch(i, { when: e.target.value })}
                      />
                    </label>
                    {s.when && (
                      <label>
                        {t('Flow.otherwise')}
                        <Input value={s.otherwise} onChange={(e) => patch(i, { otherwise: e.target.value })} />
                      </label>
                    )}
                    <label>
                      <input
                        type="checkbox"
                        checked={s.review}
                        onChange={(e) => patch(i, { review: e.target.checked })}
                      />{' '}
                      {t('Flow.waiting')}
                    </label>
                  </>
                )}
              </fieldset>
            ))}
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={steps.length >= 8}
                onClick={() => edit([...steps, newStep()])}
              >
                + {t('Tasks.objective')}
              </Button>
              {steps.length > 2 && (
                <Button type="button" variant="outline" onClick={() => edit(steps.slice(0, -1))}>
                  − {t('Tasks.objective')}
                </Button>
              )}
            </div>
          </>
        )}
        <Button disabled={pending || !agents.length}>{t('Flow.run')}</Button>
      </form>
      {error}
      {data.chains.map(c => <FlowCard key={c.id} chain={c} />)}
      {Array.from(new Set(data.batches.map((b) => b.id))).map((id) => {
        const items = data.batches.filter((b) => b.id === id);
        return (
          <details className="border-t py-3" key={id}>
            <summary className="cursor-pointer">
              {items[0]?.objective} · {items.filter((b) => b.ok && b.state === 'completed').length}/
              {items.length}
            </summary>
            {items.map((b) => (
              <div key={b.task} className="my-3 grid gap-2 rounded-xl border p-3">
                <a href={b.source} target="_blank" rel="noreferrer" className="break-all underline">
                  {b.url}
                </a>
                <Link href={'/workspace/tasks/' + b.task} className="underline">
                  {t('Approvals.openTask')} · <TaskStatus state={b.state} />
                </Link>
                {b.ok && <p className="whitespace-pre-wrap break-words">{b.reply}</p>}
                {(['failed', 'cancelled'].includes(b.state) || (!b.ok && b.state === 'completed')) && (
                  <Button
                    disabled={pending}
                    variant="outline"
                    onClick={() => run({ action: 'retry', task: b.task, id })}
                  >
                    {t('Common.retry')}
                  </Button>
                )}
              </div>
            ))}
          </details>
        );
      })}
    </details>
  );
}

type Chain = Data['chains'][number];

export function FlowCard({ chain: c }: { chain: Chain }) {
  const t = useTranslations();
  const { run, pending, error } = useFlow();
  const step = c.plan[c.position + 1];
  const target = { task: c.task, id: c.id, revision: c.revision };
  const reviewing = c.status === 'waiting';
  const hit = step && c.reply && matchesStep(step,c.reply);
  const next = step && hit!==undefined && (hit ? step.prompt : step.otherwise);
  return (
    <article id={'flow-' + c.id} className="grid min-w-0 gap-3 rounded-xl border bg-card p-4 text-sm [overflow-wrap:anywhere]">
       {c.coordinator&&<p>{t('Team.lead')} · {c.captain} · {t('Team.votes')} {c.reviewers.length}/{c.quorum} {c.reviewers.join(', ')}</p>}
       {c.coordinator&&(reviewing||c.status==='failed')&&(c.escalated?<strong>{t('Incident.flag')}</strong>:<Button disabled={pending} variant="outline" onClick={()=>run({action:'escalate',id:c.id,revision:c.revision})}>{t('Incident.send')}</Button>)}
      {c.devicePending&&<p>Connect · {t('Flow.waiting')}</p>}
      {c.device&&<p>Connect · {t('Paired.counts',c.device)}</p>}
      <strong>{c.plan[0]?.prompt} · {c.position + 1}/{c.plan.length} · {c.held
        ? t(c.state === 'completed' ? 'Supervision.held' : 'Supervision.pending')
        : t(`Flow.${c.status}`)}</strong>
      <ol className="grid gap-1">
        {c.plan.map((item, index) => <li key={index} aria-current={index===c.position?'step':undefined}
          className="rounded-lg px-2 py-1 aria-[current=step]:bg-sidebar aria-[current=step]:font-medium">
          {index+1} · {c.names[index] ?? t('Agents.defaultName')}
          {index>0 && ' · '+t('Handoff.from',{n:item.source ?? index})}
          {item.condition&&<span> · {t('Branch.condition')} · {t(`Branch.${item.condition.mode}`)}</span>}
          {c.receipts.filter(r=>r.step===index+1&&r.objective).map(r=><p key={r.task} className="whitespace-pre-wrap">{t('Tasks.objective')} · {r.objective}</p>)}
          {item.independent && ' · '+t('Handoff.reviewer')}
          {item.alternative&&<details><summary>{t('Reliability.alternative')}</summary>
           <p>{t('ReplayStep.before')} · {item.prompt}</p>
           <p>{t('ReplayStep.again')} · {item.alternative}</p>
          </details>}
        </li>)}
      </ol>
      <div className="flex flex-wrap gap-3">
        {Array.from(new Set([...c.history, c.task])).map((id, i) => (
          <Link className="underline" href={'/workspace/tasks/' + id} key={id}>{t('Approvals.openTask')} {i + 1}</Link>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{t('Reliability.used', { used:c.requests, cap:c.requestCap })}</p>
      {c.recoveries>0 && <p>v{c.revision} · {t('Tasks.objective')} · {c.objective}</p>}
      {!!c.receipts.length && <ul className="flex flex-wrap gap-2">
        {c.receipts.map(r => <li key={r.task}>
          <Link className="inline-flex rounded-lg bg-sidebar px-3 py-1 hover:underline" href={'/workspace/tasks/' + r.task}>
            {r.step} · {r.result==='checked'?t(c.plan[r.step-1]?.expect==='@review'?'Reliability.accepted':'Reliability.automatic'):t(`Reliability.${r.result}`)}
          </Link>
        </li>)}
      </ul>}
      {c.replayOf&&c.replayStep&&<div className="grid gap-1 rounded-xl bg-sidebar p-3">
        <a className="underline" href={'#flow-'+c.replayOf}>{t('ReplayStep.original')} · {c.replayOf.slice(0,8)}</a>
        <p>{t('ReplayStep.reuse')} · 1–{c.replayStep-1}</p>
        <p>{t('ReplayStep.before')} · {c.previousPrompt}</p>
        <p>{t('ReplayStep.again')} · {c.replayStep} · {c.plan[c.replayStep-1]?.prompt}</p>
      </div>}
      {c.status==='done'&&!c.atlas&&!c.conversationId&&<Link className="underline" href={'/workspace/store?blueprint='+c.id+'#blueprints'}>{t('Blueprint.source')}</Link>}
      {!c.coordinator&&<ReplayStep chain={c}/>}
      {c.blueprint&&reviewing&&<Link className="underline" href="/workspace/settings#connect">{t('Paired.title')} ↗</Link>}
      {c.status==='failed'&&c.reply&&<details><summary>{t('Reliability.revise')}</summary>
        <p>{c.objective}</p><p>{c.plan[c.position]?.expect}</p><p className="whitespace-pre-wrap">{c.reply}</p>
      </details>}
      {c.blocked && <p role="status">{t('Reliability.blocked')}</p>}
      {c.requests >= c.requestCap && <p>{t('Reliability.exhausted')}</p>}
      {!c.coordinator&&c.status === 'failed' && c.recoveries < 2 && c.requests < c.requestCap && c.receipts.at(-1)?.task === c.task &&
        <form className="grid gap-2" onSubmit={e => {
          e.preventDefault();
          run({action:'recover', ...target, objective:String(new FormData(e.currentTarget).get('objective'))});
        }}>
          <label>{t('Tasks.objective')}<Textarea name="objective" defaultValue={c.objective} maxLength={4000} required /></label>
          <Button variant="outline" disabled={pending}>{t('Reliability.recover')}</Button>
        </form>}
      {(reviewing || c.held) && c.reply && <p className="max-h-48 overflow-auto whitespace-pre-wrap">{c.reply}</p>}
      {step && (reviewing || c.status === 'running') && (
        <>
          <p>{t('Flow.step', { number: c.position + 2 })} · {c.direction || next}</p>
          <details>
            <summary className="cursor-pointer font-medium">{t('Supervision.change')}</summary>
            <form key={c.revision} className="mt-2 grid gap-2" onSubmit={e => {
              e.preventDefault();
              run({ action: 'supervise', ...target, held: c.held, direction: String(new FormData(e.currentTarget).get('direction')) });
            }}>
              <Textarea name="direction" aria-label={t('Supervision.change')} maxLength={4000} defaultValue={c.direction} />
              <p className="text-xs text-muted-foreground">{t('Supervision.note')}</p>
              <Button variant="outline" disabled={pending}>{t('Supervision.save')}</Button>
            </form>
          </details>
          {reviewing && !c.held && <p className="text-xs text-muted-foreground">{t('Playback.consequence')}</p>}
          <div className="flex flex-wrap gap-2">
            {reviewing && !c.held ? [true, false].map(approve => (
              <Button key={String(approve)} disabled={pending||approve&&c.devicePending} variant={approve ? 'default' : 'outline'}
                onClick={() => run({ action: 'decision', ...target, approve })}>
                {t(approve ? 'Approvals.approve' : 'Approvals.reject')}
              </Button>
            )) : <Button disabled={pending} variant="outline"
              onClick={() => run({ action: 'supervise', ...target, held: !c.held, direction: c.direction })}>
              {t(c.held ? 'Supervision.resume' : 'Supervision.hold')}
            </Button>}
          </div>
        </>
      )}
      {error}
    </article>
  );
}

function ReplayStep({chain:c}:{chain:Chain}){
 const all=useTranslations(),t=useTranslations('ReplayStep');
 const [position,pick]=useState(1);
 const [requestId]=useState(()=>crypto.randomUUID());
 const [created,finish]=useState('');
 const {run,pending,error}=useFlow();
 const chosen=c.plan[position];
 if(c.atlas)return <Link className="underline" href="/workspace/atlas">Atlas ↗</Link>;
 if(c.conversationId||!chosen||!c.history.length||!['done','failed'].includes(c.status))return null;
 const source=chosen.source??position;
 return <details className="min-w-0 border-t pt-3">
 <summary className="cursor-pointer font-semibold">{t('title')}</summary>
 <form key={position} className="mt-3 grid gap-3" onSubmit={e=>{
  e.preventDefault();
  const data=new FormData(e.currentTarget);
  run({action:'fork',id:requestId,original:c.id,revision:c.revision,step:position+1,objective:String(data.get('objective')),input:String(data.get('input'))||undefined,confirm:true},finish);
 }}>
 <label>{t('again')}<select className="w-full rounded-lg border bg-background p-2" value={position} onChange={e=>pick(Number(e.target.value))}>
 {c.plan.slice(1,c.history.length+1).map((s,i)=><option key={i} value={i+1}>{i+2} · {s.prompt.slice(0,80)}</option>)}</select></label>
 <ol>{c.plan.map((s,i)=><li className="break-all" key={i}>{i+1} · {t(i<position?'reuse':'again')} · {s.prompt}</li>)}</ol>
 <Link className="underline" href={'/workspace/tasks/'+c.history[source-1]}>{all('Handoff.from',{n:source})}</Link>
 <label>{all('Tasks.objective')}<Textarea name="objective" defaultValue={chosen.prompt} maxLength={4000} required/></label>
 <label>{t('input')}<Textarea name="input" maxLength={1200}/></label>
 <label><input type="checkbox" required/> {t('notice')}</label>
 {created?<a className="underline" href={'#flow-'+created}>{t('title')} ↗</a>:<Button disabled={pending}>{t('title')}</Button>}
 {error}
 </form>
 </details>;
}
